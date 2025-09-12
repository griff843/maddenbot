/**
 * Simplified Bidding Enforcement
 * Clean, manageable bidding system using extracted services
 */

const biddingState = require('./state');
const AuctionTimerManager = require('./timer-manager');
const AuctionNotificationManager = require('./notification-manager');
const { AUCTION_PHASE, AuctionPhaseManager } = require('./auction-phases');
const config = require('../../config');

class SimpleBiddingEnforcement {
  constructor() {
    this.timerManager = new AuctionTimerManager();
    this.userCooldowns = new Map();
    this.minIncrement = 5;
  }
  
  /**
   * Validate if bid can be placed
   */
  validateBiddingWindow(userId = null) {
    // Test mode bypass
    if (config.isTestMode()) {
      return {
        allowed: true,
        reason: 'TEST_MODE',
        message: '🧪 Test mode: Bidding allowed anytime'
      };
    }
    
    // Check user cooldown
    if (userId && this.isUserOnCooldown(userId)) {
      const cooldownEnd = this.userCooldowns.get(userId);
      const remainingSeconds = Math.ceil((cooldownEnd - Date.now()) / 1000);
      return {
        allowed: false,
        reason: 'USER_COOLDOWN',
        message: `⏱️ Please wait ${remainingSeconds}s before bidding again`,
        data: { remainingSeconds }
      };
    }
    
    // Check bidding window
    if (!this.timerManager.isInBiddingWindow()) {
      const timeInfo = this.timerManager.getTimeUntilWindow();
      return {
        allowed: false,
        reason: 'OUTSIDE_WINDOW',
        message: `🕐 Bidding window is closed. Opens in ${timeInfo.formatted}`,
        data: timeInfo
      };
    }
    
    return {
      allowed: true,
      message: '✅ Bidding window is open!'
    };
  }
  
  /**
   * Validate bid amount
   */
  validateBidAmount(threadId, amount, userId) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) {
      return { valid: false, error: 'Auction not found' };
    }

    const minBid = (state.currentBid || state.startingBid || 0) + this.minIncrement;
    if (amount < minBid) {
      return { 
        valid: false, 
        error: `Minimum bid is $${minBid} (current: $${state.currentBid || 0} + $${this.minIncrement} increment)` 
      };
    }

    // Don't allow self-outbidding
    if (state.currentBidder === userId) {
      return { 
        valid: false, 
        error: 'You are already the highest bidder! Let others counter-bid first.' 
      };
    }

    return { valid: true };
  }
  
  /**
   * Process bid with simplified logic
   */
  async processBid(threadId, userId, amount, thread) {
    // 1. Validate bidding window
    const windowCheck = this.validateBiddingWindow(userId);
    if (!windowCheck.allowed) {
      return {
        success: false,
        error: windowCheck.message,
        reason: windowCheck.reason
      };
    }

    // 2. Validate bid amount
    const amountCheck = this.validateBidAmount(threadId, amount, userId);
    if (!amountCheck.valid) {
      return {
        success: false,
        error: amountCheck.error,
        reason: 'INVALID_AMOUNT'
      };
    }

    // 3. Get or create auction state
    let state = biddingState.getAuctionState(threadId);
    if (!state) {
      state = biddingState.createAuctionState(threadId, {
        phase: AUCTION_PHASE.ACTIVE_BIDDING,
        teamName: 'Unknown Team'
      });
    }

    const previousBidder = state.currentBidder;
    const previousBid = state.currentBid;

    // 4. Update state
    state.currentBid = amount;
    state.currentBidder = userId;
    state.lastBidAt = Date.now();
    state.bidHistory = state.bidHistory || [];
    state.bidHistory.push({
      userId,
      amount,
      timestamp: Date.now(),
      phase: state.phase
    });

    // 5. Handle soft-close if needed
    const softCloseResult = this.timerManager.handleSoftClose(threadId, state);
    if (softCloseResult.extended) {
      state.phase = AUCTION_PHASE.SOFT_CLOSE;
    }

    // 6. Set user cooldown
    this.setUserCooldown(userId);

    // 7. Save state
    biddingState.updateAuctionState(threadId, state);

    // 8. Update thread
    await AuctionNotificationManager.updateThreadStatus(thread, state, this.timerManager, AuctionPhaseManager);

    // 9. Send outbid notification
    if (previousBidder && previousBidder !== userId) {
      await AuctionNotificationManager.sendOutbidNotification(
        thread.client, previousBidder, userId, state.teamName, amount, previousBid, threadId
      );
    }

    console.log(`💰 Bid processed: ${userId} bid $${amount} on thread ${threadId}`);
    
    return {
      success: true,
      currentBid: amount,
      currentBidder: userId,
      previousBidder,
      previousBid,
      softCloseExtension: softCloseResult.extended,
      remainingExtensions: softCloseResult.remainingExtensions
    };
  }
  
  /**
   * Complete auction and start payment process
   */
  async completeAuction(threadId, thread, winnerId, winningBid) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) return { success: false, error: 'Auction not found' };
    
    state.phase = AUCTION_PHASE.PAYMENT_PENDING;
    state.winner = winnerId;
    state.winningBid = winningBid;
    state.completedAt = Date.now();
    state.paymentDeadline = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
    
    biddingState.updateAuctionState(threadId, state);
    
    // Schedule payment deadline
    this.timerManager.schedulePaymentDeadline(threadId, async () => {
      await this.handlePaymentDeadline(threadId, thread);
    });
    
    // Notify winner
    await AuctionNotificationManager.sendAuctionComplete(
      thread.client, winnerId, state.teamName, winningBid, threadId
    );
    
    // Update thread
    await AuctionNotificationManager.updateThreadStatus(thread, state, this.timerManager, AuctionPhaseManager);
    
    console.log(`🎉 Auction completed: ${winnerId} wins ${state.teamName} for $${winningBid}`);
    return { success: true };
  }
  
  /**
   * Mark payment as received
   */
  markPaymentReceived(threadId, userId, amount) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) return false;
    
    state.paymentReceived = true;
    state.paidBy = userId;
    state.paidAmount = amount;
    state.paidAt = Date.now();
    state.phase = AUCTION_PHASE.COMPLETED;
    
    biddingState.updateAuctionState(threadId, state);
    
    // Clear timers
    this.timerManager.clearThreadTimers(threadId);
    
    console.log(`💰 Payment confirmed for thread ${threadId}: ${userId} paid $${amount}`);
    return true;
  }
  
  /**
   * Handle payment deadline timeout
   */
  async handlePaymentDeadline(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== AUCTION_PHASE.PAYMENT_PENDING) return;

    if (state.paymentReceived) {
      state.phase = AUCTION_PHASE.COMPLETED;
      biddingState.updateAuctionState(threadId, state);
      return;
    }

    // Payment timeout - auction fails (simplified)
    state.phase = AUCTION_PHASE.FAILED;
    biddingState.updateAuctionState(threadId, state);
    
    await AuctionNotificationManager.updateThreadStatus(thread, state, this.timerManager, AuctionPhaseManager);
    
    console.log(`❌ Payment deadline passed for thread ${threadId} - auction failed`);
  }
  
  /**
   * User cooldown management
   */
  setUserCooldown(userId) {
    this.userCooldowns.set(userId, Date.now() + 30000); // 30 seconds
  }

  isUserOnCooldown(userId) {
    const cooldownEnd = this.userCooldowns.get(userId);
    return cooldownEnd && Date.now() < cooldownEnd;
  }
  
  /**
   * Cleanup resources
   */
  cleanup() {
    this.timerManager.cleanup();
    this.userCooldowns.clear();
  }
}

module.exports = SimpleBiddingEnforcement;