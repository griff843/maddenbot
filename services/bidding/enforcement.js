/**
 * Comprehensive Bidding Enforcement System
 * 
 * Enforces daily bidding windows, anti-sniping, sealed auctions, and payment deadlines
 * as specified in the requirements. Integrates with existing bid threads and payment system.
 */

const { DateTime } = require('luxon');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const biddingState = require('./state');
const config = require('../../config');
const { loadData, saveData } = require('../storage');

// Environment configuration with defaults
const getBiddingConfig = () => ({
  windowTz: process.env.BID_WINDOW_TZ || 'America/New_York',
  windowStart: process.env.BID_WINDOW_START || '19:00', // 7 PM
  windowEnd: process.env.BID_WINDOW_END || '23:00',     // 11 PM
  minIncrement: parseInt(process.env.BID_MIN_INCREMENT) || 5,
  softCloseMinutes: parseInt(process.env.BID_SOFT_CLOSE_MINUTES) || 5,
  maxExtensionsPerNight: parseInt(process.env.BID_MAX_EXTENSIONS_PER_NIGHT) || 3,
  winnerPayDeadlineHours: parseInt(process.env.BID_WINNER_PAY_DEADLINE_HOURS) || 24,
  runnerupPayDeadlineHours: parseInt(process.env.BID_RUNNERUP_PAY_DEADLINE_HOURS) || 24,
  lightningReopenHours: parseInt(process.env.BID_LIGHTNING_REOPEN_HOURS) || 1,
  sealedSecondPrice: process.env.SEALED_SECOND_PRICE === 'true'
});

// Auction phases
const AUCTION_PHASE = {
  WAITING_FOR_WINDOW: 'WAITING_FOR_WINDOW',     // Outside bidding window
  ACTIVE_BIDDING: 'ACTIVE_BIDDING',             // Within bidding window
  SOFT_CLOSE: 'SOFT_CLOSE',                     // Final minutes with extensions
  CARRIED_OVER: 'CARRIED_OVER',                 // Carried to next day
  SEALED_BIDDING: 'SEALED_BIDDING',             // Sealed max-bid phase
  PAYMENT_PENDING: 'PAYMENT_PENDING',           // Winner payment deadline
  RUNNERUP_OFFER: 'RUNNERUP_OFFER',            // Runner-up payment window
  LIGHTNING_AUCTION: 'LIGHTNING_AUCTION',       // Emergency lightning auction
  COMPLETED: 'COMPLETED',                       // Auction resolved
  FAILED: 'FAILED'                             // Failed to resolve
};

// User cooldowns (30s self-outbid protection)
const userCooldowns = new Map();

class BiddingEnforcementService {
  constructor() {
    this.config = getBiddingConfig();
    this.timers = new Map(); // Active timers
    this.sealedBids = new Map(); // Sealed bid storage
  }

  /**
   * Validate if bid can be placed during current window
   */
  validateBiddingWindow(userId = null) {
    // Allow bidding anytime during test mode
    if (config.isTestMode()) {
      return {
        allowed: true,
        reason: 'TEST_MODE',
        message: '🧪 Test mode: Bidding allowed anytime'
      };
    }

    const now = DateTime.now().setZone(this.config.windowTz);
    const windowStart = DateTime.fromFormat(this.config.windowStart, 'HH:mm').setZone(this.config.windowTz);
    const windowEnd = DateTime.fromFormat(this.config.windowEnd, 'HH:mm').setZone(this.config.windowTz);
    
    // Adjust for same day
    const todayStart = windowStart.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });
    const todayEnd = windowEnd.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });

    const isInWindow = now >= todayStart && now <= todayEnd;
    
    // Check user cooldown if provided
    if (userId && this.isUserOnCooldown(userId)) {
      const cooldownEnd = userCooldowns.get(userId);
      const remainingSeconds = Math.ceil((cooldownEnd - Date.now()) / 1000);
      return {
        allowed: false,
        reason: 'USER_COOLDOWN',
        message: `⏱️ Please wait ${remainingSeconds}s before bidding again (anti-spam protection)`,
        data: { remainingSeconds }
      };
    }

    if (!isInWindow) {
      const nextWindow = todayStart > now ? todayStart : todayStart.plus({ days: 1 });
      const timeUntilWindow = nextWindow.diff(now);
      
      return {
        allowed: false,
        reason: 'OUTSIDE_WINDOW',
        message: this.formatWindowClosedMessage(now, nextWindow, timeUntilWindow),
        data: {
          currentTime: now.toFormat('h:mm a'),
          windowStart: this.config.windowStart,
          windowEnd: this.config.windowEnd,
          timezone: this.config.windowTz,
          nextWindowAt: nextWindow.toISO(),
          countdown: timeUntilWindow.toFormat("h'h' m'm'") 
        }
      };
    }

    return {
      allowed: true,
      message: '✅ Bidding window is open!',
      data: {
        windowEndsAt: todayEnd.toISO(),
        remainingTime: todayEnd.diff(now).toFormat("h'h' m'm'")
      }
    };
  }

  /**
   * Format friendly window closed message with timezone clarity
   */
  formatWindowClosedMessage(currentTime, nextWindow, timeUntilWindow) {
    const currentTimeStr = currentTime.toFormat('h:mm a');
    const nextWindowStr = nextWindow.toFormat('h:mm a');
    const countdownStr = timeUntilWindow.toFormat("h'h' m'm'");
    const timezoneStr = this.config.windowTz.replace('_', ' ');
    
    return `🕐 **Bidding is currently closed**\n\n` +
           `**Current time:** ${currentTimeStr} (${timezoneStr})\n` +
           `**Bidding hours:** ${this.config.windowStart} - ${this.config.windowEnd} ${timezoneStr}\n` +
           `**Next window opens:** ${nextWindowStr} (in ${countdownStr})`;
  }

  /**
   * Validate bid amount and increment
   */
  validateBidAmount(threadId, amount, userId) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) {
      return { valid: false, error: 'Auction not found' };
    }

    const minBid = (state.currentBid || state.startingBid || 0) + this.config.minIncrement;
    if (amount < minBid) {
      return { 
        valid: false, 
        error: `Minimum bid is $${minBid} (current: $${state.currentBid || 0} + $${this.config.minIncrement} increment)` 
      };
    }

    // Don't allow bidding against yourself
    if (state.currentBidder === userId) {
      return { 
        valid: false, 
        error: 'You are already the highest bidder! Let others counter-bid first.' 
      };
    }

    return { valid: true };
  }

  /**
   * Process bid placement with all enforcement rules
   */
  async processBid(threadId, userId, amount, thread) {
    // 1. Check bidding window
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

    // 3. Update auction state
    const state = biddingState.getAuctionState(threadId) || biddingState.createAuctionState(threadId);
    const previousBidder = state.currentBidder;
    const previousBid = state.currentBid;

    // Update state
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

    // 4. Check for soft-close conditions
    const softCloseResult = await this.handleSoftClose(threadId, state, thread);
    
    // 5. Set user cooldown
    this.setUserCooldown(userId);

    // 6. Save state
    biddingState.saveAuctionState(threadId, state);

    // 7. Update thread with new status
    await this.updateThreadStatus(thread, state);

    // 8. Send DM notification to previous bidder if they were outbid
    if (previousBidder && previousBidder !== userId) {
      await this.notifyOutbid(thread.client, previousBidder, userId, state.teamName, amount, previousBid, threadId);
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
   * Handle soft-close anti-sniping logic
   */
  async handleSoftClose(threadId, state, thread) {
    const now = Date.now();
    const windowEnd = this.getTodayWindowEnd();
    const timeUntilWindowEnd = windowEnd - now;
    const softCloseMs = this.config.softCloseMinutes * 60 * 1000;

    // Initialize extensions counter for the day if needed
    const today = new Date().toDateString();
    if (!state.dailyExtensions) state.dailyExtensions = {};
    if (!state.dailyExtensions[today]) state.dailyExtensions[today] = 0;

    const extensionsUsed = state.dailyExtensions[today];
    const canExtend = extensionsUsed < this.config.maxExtensionsPerNight;

    // Check if we're in soft-close window
    if (timeUntilWindowEnd <= softCloseMs && timeUntilWindowEnd > 0) {
      state.phase = AUCTION_PHASE.SOFT_CLOSE;
      
      if (canExtend) {
        // Extend the window
        const extensionMs = this.config.softCloseMinutes * 60 * 1000;
        state.dailyExtensions[today]++;
        
        // Cancel existing timer and set new one
        if (this.timers.has(threadId)) {
          clearTimeout(this.timers.get(threadId));
        }
        
        const timer = setTimeout(async () => {
          await this.handleWindowEnd(threadId, thread);
        }, extensionMs);
        
        this.timers.set(threadId, timer);
        
        console.log(`⏰ Soft-close extension ${extensionsUsed + 1}/${this.config.maxExtensionsPerNight} for thread ${threadId}`);
        
        return {
          extended: true,
          remainingExtensions: this.config.maxExtensionsPerNight - (extensionsUsed + 1),
          extensionMinutes: this.config.softCloseMinutes
        };
      } else {
        // No more extensions - auction will carry over
        state.phase = AUCTION_PHASE.CARRIED_OVER;
        console.log(`📅 Auction in thread ${threadId} will carry over to next day (max extensions reached)`);
      }
    }
    
    return {
      extended: false,
      remainingExtensions: this.config.maxExtensionsPerNight - extensionsUsed,
      carryOver: !canExtend && timeUntilWindowEnd <= softCloseMs
    };
  }

  /**
   * Handle window end - transition to sealed bidding if needed
   */
  async handleWindowEnd(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) return;

    const today = new Date().toDateString();
    const extensionsUsed = state.dailyExtensions?.[today] || 0;
    
    if (extensionsUsed >= this.config.maxExtensionsPerNight) {
      // Carry over to next window
      state.phase = AUCTION_PHASE.CARRIED_OVER;
      await this.updateThreadStatus(thread, state);
      console.log(`📅 Auction carried over in thread ${threadId}`);
      
      // Schedule check for next window
      const tomorrow = this.getTomorrowWindowStart();
      setTimeout(async () => {
        await this.checkCarriedOverAuction(threadId, thread);
      }, tomorrow - Date.now());
      
    } else {
      // Move to sealed bidding phase
      await this.initiateSealedBidding(threadId, thread, state);
    }
  }

  /**
   * Initiate sealed max-bid phase for unresolved auctions
   */
  async initiateSealedBidding(threadId, thread, state) {
    state.phase = AUCTION_PHASE.SEALED_BIDDING;
    state.sealedBiddingStarted = Date.now();
    state.sealedBiddingEnds = Date.now() + (30 * 60 * 1000); // 30 minutes
    
    // Get top 2 unique bidders
    const bidders = this.getTopBidders(state, 2);
    if (bidders.length < 2) {
      // Only one bidder - they win
      await this.completeAuction(threadId, thread, state, bidders[0]);
      return;
    }

    // DM top 2 bidders for sealed max bids
    state.sealedBidders = bidders.map(b => b.userId);
    
    for (const bidder of bidders) {
      try {
        const user = await thread.client.users.fetch(bidder.userId);
        await this.sendSealedBidDM(user, threadId, state, bidder.amount);
      } catch (error) {
        console.error(`Failed to DM sealed bid to ${bidder.userId}:`, error);
      }
    }

    await this.updateThreadStatus(thread, state);
    
    // Set timer for sealed bidding end
    const timer = setTimeout(async () => {
      await this.processSealedBids(threadId, thread);
    }, 30 * 60 * 1000);
    
    this.timers.set(`sealed_${threadId}`, timer);
    
    console.log(`🔒 Sealed bidding initiated for thread ${threadId} with ${bidders.length} bidders`);
  }

  /**
   * Send DM for sealed max-bid
   */
  async sendSealedBidDM(user, threadId, state, currentBid) {
    const embed = new EmbedBuilder()
      .setTitle('🔒 Sealed Max-Bid Required')
      .setDescription(
        `The auction in thread <#${threadId}> requires a sealed max-bid to resolve.\n\n` +
        `**Your current bid:** $${currentBid}\n` +
        `**Instructions:** Reply with your maximum bid amount (must be ≥ $${currentBid + this.config.minIncrement})\n` +
        `**Time limit:** 30 minutes\n\n` +
        `${this.config.sealedSecondPrice ? 
          '**Pricing:** Winner pays 2nd highest bid + $5 (sealed second-price auction)' : 
          '**Pricing:** Winner pays their own bid'}`
      )
      .setColor(0xFF6B00)
      .setFooter({ text: 'Reply to this DM with just your bid amount (e.g., "150")' })
      .setTimestamp();

    try {
      await user.send({ embeds: [embed] });
      console.log(`📧 Sealed bid DM sent to ${user.id} for thread ${threadId}`);
    } catch (error) {
      console.error(`Failed to send sealed bid DM to ${user.id}:`, error);
    }
  }

  /**
   * Process sealed bid responses
   */
  async processSealedBids(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== AUCTION_PHASE.SEALED_BIDDING) return;

    const sealedBids = this.sealedBids.get(threadId) || new Map();
    const bidders = state.sealedBidders || [];
    
    // Get valid sealed bids
    const validBids = [];
    for (const bidderId of bidders) {
      const bid = sealedBids.get(bidderId);
      if (bid && bid.amount >= state.currentBid + this.config.minIncrement) {
        validBids.push({ userId: bidderId, amount: bid.amount });
      }
    }

    if (validBids.length === 0) {
      // No valid sealed bids - current winner wins
      await this.completeAuction(threadId, thread, state, { userId: state.currentBidder, amount: state.currentBid });
      return;
    }

    // Sort by amount (highest first)
    validBids.sort((a, b) => b.amount - a.amount);
    
    const winner = validBids[0];
    let finalPrice = winner.amount;
    
    if (this.config.sealedSecondPrice && validBids.length > 1) {
      // Second-price auction: winner pays second highest + increment
      finalPrice = validBids[1].amount + this.config.minIncrement;
    }
    
    // Update state
    state.currentBid = finalPrice;
    state.currentBidder = winner.userId;
    state.sealedWinner = winner.userId;
    state.sealedFinalPrice = finalPrice;
    
    await this.completeAuction(threadId, thread, state, { userId: winner.userId, amount: finalPrice });
    
    // Post results to thread
    await this.postSealedBidResults(thread, state, validBids, finalPrice);
    
    console.log(`🏆 Sealed bidding completed for thread ${threadId}: ${winner.userId} wins at $${finalPrice}`);
  }

  /**
   * Complete auction and initiate payment process
   */
  async completeAuction(threadId, thread, state, winner) {
    state.phase = AUCTION_PHASE.PAYMENT_PENDING;
    state.winner = winner.userId;
    state.winningBid = winner.amount;
    state.completedAt = Date.now();
    state.paymentDeadline = Date.now() + (this.config.winnerPayDeadlineHours * 60 * 60 * 1000);
    
    biddingState.saveAuctionState(threadId, state);
    await this.updateThreadStatus(thread, state);
    
    // Schedule payment deadline check
    const timer = setTimeout(async () => {
      await this.handlePaymentDeadline(threadId, thread);
    }, this.config.winnerPayDeadlineHours * 60 * 60 * 1000);
    
    this.timers.set(`payment_${threadId}`, timer);
    
    console.log(`🎉 Auction completed in thread ${threadId}: ${winner.userId} wins at $${winner.amount}`);
  }

  /**
   * Handle payment deadline - offer to runner-up or lightning auction
   */
  async handlePaymentDeadline(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== AUCTION_PHASE.PAYMENT_PENDING) return;

    // Check if payment was made (this would be updated by payment system)
    if (state.paymentReceived) {
      state.phase = AUCTION_PHASE.COMPLETED;
      biddingState.saveAuctionState(threadId, state);
      return;
    }

    // Payment not received - get runner-ups
    const runnerUps = this.getTopBidders(state, 5).slice(1); // Exclude winner
    
    if (runnerUps.length === 0) {
      // No runner-ups - auction fails
      state.phase = AUCTION_PHASE.FAILED;
      await this.updateThreadStatus(thread, state);
      return;
    }

    if (runnerUps.length === 1) {
      // Single runner-up gets direct offer
      await this.offerToRunnerUp(threadId, thread, state, runnerUps[0]);
    } else {
      // Multiple runner-ups - lightning auction
      await this.initiateLightningAuction(threadId, thread, state, runnerUps);
    }
  }

  /**
   * Offer to single runner-up
   */
  async offerToRunnerUp(threadId, thread, state, runnerUp) {
    state.phase = AUCTION_PHASE.RUNNERUP_OFFER;
    state.runnerUpOfferedTo = runnerUp.userId;
    state.runnerUpOfferPrice = runnerUp.amount;
    state.runnerUpDeadline = Date.now() + (this.config.runnerupPayDeadlineHours * 60 * 60 * 1000);
    
    biddingState.saveAuctionState(threadId, state);
    await this.updateThreadStatus(thread, state);
    
    // Set timer for runner-up deadline
    const timer = setTimeout(async () => {
      await this.handleRunnerUpDeadline(threadId, thread);
    }, this.config.runnerupPayDeadlineHours * 60 * 60 * 1000);
    
    this.timers.set(`runnerup_${threadId}`, timer);
    
    console.log(`🥈 Runner-up offer made in thread ${threadId} to ${runnerUp.userId} for $${runnerUp.amount}`);
  }

  /**
   * Initiate lightning auction for multiple runner-ups
   */
  async initiateLightningAuction(threadId, thread, state, runnerUps) {
    state.phase = AUCTION_PHASE.LIGHTNING_AUCTION;
    state.lightningStarted = Date.now();
    state.lightningEnds = Date.now() + (this.config.lightningReopenHours * 60 * 60 * 1000);
    state.lightningParticipants = runnerUps.map(r => r.userId);
    
    // Reset bidding state for lightning round
    const topBid = Math.max(...runnerUps.map(r => r.amount));
    state.currentBid = topBid;
    state.currentBidder = runnerUps.find(r => r.amount === topBid).userId;
    
    biddingState.saveAuctionState(threadId, state);
    await this.updateThreadStatus(thread, state);
    
    // Set timer for lightning auction end
    const timer = setTimeout(async () => {
      await this.handleLightningEnd(threadId, thread);
    }, this.config.lightningReopenHours * 60 * 60 * 1000);
    
    this.timers.set(`lightning_${threadId}`, timer);
    
    console.log(`⚡ Lightning auction started in thread ${threadId} with ${runnerUps.length} participants`);
  }

  /**
   * Handle lightning auction end
   */
  async handleLightningEnd(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== AUCTION_PHASE.LIGHTNING_AUCTION) return;

    await this.completeAuction(threadId, thread, state, {
      userId: state.currentBidder,
      amount: state.currentBid
    });
    
    console.log(`⚡ Lightning auction completed in thread ${threadId}`);
  }

  /**
   * Update thread status with current auction state
   */
  async updateThreadStatus(thread, state) {
    const embed = new EmbedBuilder()
      .setTitle(`🏆 ${state.teamName || 'Team'} Auction`)
      .setColor(this.getPhaseColor(state.phase))
      .setDescription(this.getPhaseDescription(state.phase, state));

    // Add current bid info if active
    if (state.currentBid && state.currentBidder) {
      embed.addFields(
        { name: 'Current Bid', value: `$${state.currentBid}`, inline: true },
        { name: 'Current Leader', value: `<@${state.currentBidder}>`, inline: true }
      );
    }

    // Add phase-specific fields
    switch (state.phase) {
      case AUCTION_PHASE.ACTIVE_BIDDING:
        const windowEnd = this.getTodayWindowEnd();
        const timeLeft = Math.max(0, windowEnd - Date.now());
        embed.addFields(
          { name: 'Window Closes', value: `<t:${Math.floor(windowEnd / 1000)}:R>`, inline: true },
          { name: 'Min Next Bid', value: `$${(state.currentBid || 0) + this.config.minIncrement}`, inline: true }
        );
        break;
        
      case AUCTION_PHASE.SOFT_CLOSE:
        const today = new Date().toDateString();
        const extensionsUsed = state.dailyExtensions?.[today] || 0;
        embed.addFields(
          { name: 'Soft Close', value: '⚠️ Final minutes!', inline: true },
          { name: 'Extensions Used', value: `${extensionsUsed}/${this.config.maxExtensionsPerNight}`, inline: true }
        );
        break;
        
      case AUCTION_PHASE.PAYMENT_PENDING:
        if (state.paymentDeadline) {
          embed.addFields(
            { name: 'Payment Due', value: `<t:${Math.floor(state.paymentDeadline / 1000)}:R>`, inline: true }
          );
        }
        break;
    }

    // Recent bid history
    if (state.bidHistory && state.bidHistory.length > 0) {
      const recentBids = state.bidHistory
        .slice(-5)
        .reverse()
        .map(bid => `<@${bid.userId}>: $${bid.amount}`)
        .join('\n');
      
      embed.addFields({ name: 'Recent Bids', value: recentBids, inline: false });
    }

    embed.setFooter({ text: this.getPhaseFooter(state.phase) })
      .setTimestamp();

    try {
      await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Error updating thread status:', error);
    }
  }

  /**
   * User cooldown management
   */
  setUserCooldown(userId) {
    userCooldowns.set(userId, Date.now() + 30000); // 30 second cooldown
  }

  isUserOnCooldown(userId) {
    const cooldownEnd = userCooldowns.get(userId);
    return cooldownEnd && Date.now() < cooldownEnd;
  }

  /**
   * Helper methods
   */
  getTodayWindowEnd() {
    const now = DateTime.now().setZone(this.config.windowTz);
    const windowEnd = DateTime.fromFormat(this.config.windowEnd, 'HH:mm').setZone(this.config.windowTz);
    return windowEnd.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    }).toMillis();
  }

  getTomorrowWindowStart() {
    const now = DateTime.now().setZone(this.config.windowTz);
    const windowStart = DateTime.fromFormat(this.config.windowStart, 'HH:mm').setZone(this.config.windowTz);
    return windowStart.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    }).plus({ days: 1 }).toMillis();
  }

  getTopBidders(state, limit = 5) {
    if (!state.bidHistory) return [];
    
    // Group by user, keeping highest bid per user
    const userBids = new Map();
    for (const bid of state.bidHistory) {
      if (!userBids.has(bid.userId) || userBids.get(bid.userId).amount < bid.amount) {
        userBids.set(bid.userId, bid);
      }
    }
    
    return Array.from(userBids.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, limit)
      .map(bid => ({ userId: bid.userId, amount: bid.amount }));
  }

  getPhaseColor(phase) {
    switch (phase) {
      case AUCTION_PHASE.ACTIVE_BIDDING: return 0x00FF00;
      case AUCTION_PHASE.SOFT_CLOSE: return 0xFF8800;
      case AUCTION_PHASE.SEALED_BIDDING: return 0x8800FF;
      case AUCTION_PHASE.PAYMENT_PENDING: return 0x0088FF;
      case AUCTION_PHASE.COMPLETED: return 0x888888;
      default: return 0x666666;
    }
  }

  getPhaseDescription(phase, state) {
    switch (phase) {
      case AUCTION_PHASE.WAITING_FOR_WINDOW: return '🕐 Waiting for bidding window to open';
      case AUCTION_PHASE.ACTIVE_BIDDING: return '🔥 Bidding is active! Place your bids now!';
      case AUCTION_PHASE.SOFT_CLOSE: return '⚠️ Final minutes! Bids may extend the window.';
      case AUCTION_PHASE.CARRIED_OVER: return '📅 Carried over to next bidding window';
      case AUCTION_PHASE.SEALED_BIDDING: return '🔒 Sealed bidding phase - DMs sent to top bidders';
      case AUCTION_PHASE.PAYMENT_PENDING: return `💳 Payment pending from winner <@${state.winner}>`;
      case AUCTION_PHASE.RUNNERUP_OFFER: return `🥈 Offer extended to runner-up <@${state.runnerUpOfferedTo}>`;
      case AUCTION_PHASE.LIGHTNING_AUCTION: return '⚡ Lightning auction! Quick bidding round for runner-ups!';
      case AUCTION_PHASE.COMPLETED: return `✅ Auction completed! Winner: <@${state.winner}> for $${state.winningBid}`;
      case AUCTION_PHASE.FAILED: return '❌ Auction failed to resolve';
      default: return 'Unknown auction phase';
    }
  }

  getPhaseFooter(phase) {
    switch (phase) {
      case AUCTION_PHASE.ACTIVE_BIDDING: return 'Use /bid place <amount> to bid';
      case AUCTION_PHASE.SOFT_CLOSE: return 'Final chance to bid!';
      case AUCTION_PHASE.SEALED_BIDDING: return 'Check your DMs for sealed bid instructions';
      case AUCTION_PHASE.LIGHTNING_AUCTION: return 'Quick lightning round - bid fast!';
      default: return 'Powered by Comprehensive Bidding System';
    }
  }

  /**
   * Mark payment as received (called by payment system)
   */
  markPaymentReceived(threadId, userId, amount) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) return false;
    
    state.paymentReceived = true;
    state.paidBy = userId;
    state.paidAmount = amount;
    state.paidAt = Date.now();
    state.phase = AUCTION_PHASE.COMPLETED;
    
    biddingState.saveAuctionState(threadId, state);
    
    // Cancel any pending timers
    ['payment', 'runnerup', 'lightning'].forEach(prefix => {
      const timerId = `${prefix}_${threadId}`;
      if (this.timers.has(timerId)) {
        clearTimeout(this.timers.get(timerId));
        this.timers.delete(timerId);
      }
    });
    
    console.log(`💰 Payment confirmed for thread ${threadId}: ${userId} paid $${amount}`);
    return true;
  }

  /**
   * Handle sealed bid DM responses
   */
  processSealedBidResponse(userId, threadId, amount) {
    if (!this.sealedBids.has(threadId)) {
      this.sealedBids.set(threadId, new Map());
    }
    
    this.sealedBids.get(threadId).set(userId, {
      amount: parseInt(amount),
      timestamp: Date.now()
    });
    
    console.log(`🔒 Sealed bid received from ${userId} for thread ${threadId}: $${amount}`);
  }

  /**
   * Handle carried over auction check
   */
  async checkCarriedOverAuction(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== 'CARRIED_OVER') return;

    // Check if we're now in a bidding window
    const windowCheck = this.validateBiddingWindow();
    if (windowCheck.allowed) {
      // Resume the auction
      state.phase = 'ACTIVE_BIDDING';
      // Reset daily extensions for new day
      const today = new Date().toDateString();
      if (!state.dailyExtensions) state.dailyExtensions = {};
      state.dailyExtensions[today] = 0;
      
      biddingState.saveAuctionState(threadId, state);
      await this.updateThreadStatus(thread, state);
      
      console.log(`📅 Carried-over auction resumed for thread ${threadId}`);
    }
  }

  /**
   * Handle runner-up deadline
   */
  async handleRunnerUpDeadline(threadId, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state || state.phase !== 'RUNNERUP_OFFER') return;

    // Check if payment was made
    if (state.paymentReceived) {
      state.phase = 'COMPLETED';
      biddingState.saveAuctionState(threadId, state);
      return;
    }

    // No payment - auction fails
    state.phase = 'FAILED';
    biddingState.saveAuctionState(threadId, state);
    await this.updateThreadStatus(thread, state);
    
    console.log(`❌ Runner-up payment deadline passed for thread ${threadId} - auction failed`);
  }

  /**
   * Post sealed bid results to thread
   */
  async postSealedBidResults(thread, state, validBids, finalPrice) {
    const { EmbedBuilder } = require('discord.js');
    
    const embed = new EmbedBuilder()
      .setTitle('🔒 Sealed Bid Results')
      .setDescription(`The sealed bidding phase has concluded!`)
      .setColor(0x8800FF)
      .addFields(
        { name: 'Winner', value: `<@${state.sealedWinner}>`, inline: true },
        { name: 'Winning Amount', value: `$${finalPrice}`, inline: true },
        { name: 'Bidding Method', value: this.config.sealedSecondPrice ? 'Second-Price' : 'First-Price', inline: true }
      );

    if (this.config.sealedSecondPrice && validBids.length > 1) {
      embed.addFields({
        name: 'Pricing Details',
        value: `Winner pays 2nd highest bid ($${validBids[1].amount}) + $${this.config.minIncrement} = $${finalPrice}`,
        inline: false
      });
    }

    // Show bid summary (without revealing individual bids for privacy)
    embed.addFields({
      name: 'Bid Summary',
      value: `${validBids.length} valid sealed bids received`,
      inline: true
    });

    embed.setFooter({ text: 'Payment deadline has started for the winner' })
      .setTimestamp();

    try {
      await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Error posting sealed bid results:', error);
    }
  }

  /**
   * Send DM notification when a player is outbid
   */
  async notifyOutbid(client, outbidUserId, newBidderId, teamName, newBidAmount, previousBidAmount, threadId) {
    try {
      const outbidUser = await client.users.fetch(outbidUserId);
      const newBidder = await client.users.fetch(newBidderId);
      
      const embed = new EmbedBuilder()
        .setTitle('⚠️ You\'ve Been Outbid!')
        .setDescription(`Your bid for **${teamName || 'the team'}** has been surpassed!`)
        .setColor(0xFF6B00)
        .addFields(
          { name: 'Your Bid', value: `$${previousBidAmount}`, inline: true },
          { name: 'New High Bid', value: `$${newBidAmount}`, inline: true },
          { name: 'Outbid By', value: newBidder.username, inline: true },
          { name: 'Auction Thread', value: `<#${threadId}>`, inline: false },
          { name: 'Action Required', value: 'Place a higher bid to stay in the running!', inline: false }
        )
        .setFooter({ text: 'Use /bid place to counter-bid' })
        .setTimestamp();

      await outbidUser.send({ embeds: [embed] });
      console.log(`📧 Outbid notification sent to ${outbidUser.username} for ${teamName}`);
    } catch (error) {
      console.error(`Failed to send outbid notification to ${outbidUserId}:`, error);
    }
  }

  /**
   * Cleanup old data
   */
  cleanup() {
    const now = Date.now();
    const oneWeekAgo = now - (7 * 24 * 60 * 60 * 1000);
    
    // Clear old cooldowns
    for (const [userId, cooldownEnd] of userCooldowns.entries()) {
      if (cooldownEnd < now) {
        userCooldowns.delete(userId);
      }
    }
    
    // Clear old sealed bids
    for (const [threadId, bids] of this.sealedBids.entries()) {
      for (const [userId, bid] of bids.entries()) {
        if (bid.timestamp < oneWeekAgo) {
          bids.delete(userId);
        }
      }
      if (bids.size === 0) {
        this.sealedBids.delete(threadId);
      }
    }
  }
}

module.exports = new BiddingEnforcementService();