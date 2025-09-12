/**
 * Payment Integration for Bidding System
 * 
 * Integrates the comprehensive bidding enforcement system with the existing payment infrastructure.
 * Handles payment confirmation, deadline enforcement, and auction completion.
 */

const biddingEnforcement = require('./enforcement');
const biddingState = require('./state');
// const { FulfillmentService } = require('../payments/fulfillment'); // Temporarily disabled
const { ManualPaymentService } = require('../payments/manual');
const config = require('../../config');

class BiddingPaymentIntegration {
  constructor() {
    // this.fulfillmentService = new FulfillmentService(); // Temporarily disabled
    this.manualPaymentService = new ManualPaymentService();
    this.monitoringInterval = null;
    this.isMonitoring = false;
  }

  /**
   * Start monitoring for payment confirmations
   */
  startMonitoring() {
    if (this.isMonitoring) {
      console.log('Bidding payment monitoring already active');
      return;
    }

    this.isMonitoring = true;
    console.log('🔄 Starting bidding payment monitoring...');

    // Check every 30 seconds for payment confirmations
    this.monitoringInterval = setInterval(() => {
      this.checkPaymentConfirmations();
    }, 30 * 1000);

    // Run initial check
    this.checkPaymentConfirmations();
  }

  /**
   * Stop payment monitoring
   */
  stopMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
    this.isMonitoring = false;
    console.log('🛑 Stopped bidding payment monitoring');
  }

  /**
   * Check for payment confirmations from both PayPal and manual payments
   */
  async checkPaymentConfirmations() {
    try {
      const paymentPendingAuctions = biddingState.getAuctionsByPhase('PAYMENT_PENDING');
      const runnerupOfferAuctions = biddingState.getAuctionsByPhase('RUNNERUP_OFFER');

      const allPendingAuctions = [...paymentPendingAuctions, ...runnerupOfferAuctions];

      for (const auction of allPendingAuctions) {
        await this.checkAuctionPayment(auction);
      }
    } catch (error) {
      console.error('Error checking payment confirmations:', error);
    }
  }

  /**
   * Check payment status for a specific auction
   */
  async checkAuctionPayment(auction) {
    const threadId = auction.threadId;
    const expectedAmount = auction.phase === 'RUNNERUP_OFFER' ? 
      auction.runnerUpOfferPrice : auction.winningBid;
    const expectedPayer = auction.phase === 'RUNNERUP_OFFER' ?
      auction.runnerUpOfferedTo : auction.winner;

    // Check both manual and automated payment systems
    const paymentFound = await this.findPaymentForAuction(
      threadId,
      expectedPayer,
      expectedAmount,
      auction.teamName
    );

    if (paymentFound) {
      await this.processPaymentConfirmation(threadId, paymentFound);
    }
  }

  /**
   * Search for payments across different payment systems
   */
  async findPaymentForAuction(threadId, userId, expectedAmount, teamName) {
    try {
      // Check manual payments
      const manualPayment = await this.findManualPayment(userId, expectedAmount, teamName);
      if (manualPayment) {
        return {
          type: 'manual',
          payment: manualPayment,
          userId: userId,
          amount: manualPayment.amount
        };
      }

      // Check PayPal payments (would need integration with existing PayPal service)
      const paypalPayment = await this.findPayPalPayment(userId, expectedAmount, teamName);
      if (paypalPayment) {
        return {
          type: 'paypal',
          payment: paypalPayment,
          userId: userId,
          amount: paypalPayment.amount
        };
      }

      return null;
    } catch (error) {
      console.error(`Error finding payment for auction ${threadId}:`, error);
      return null;
    }
  }

  /**
   * Find manual payment for user/amount/team
   */
  async findManualPayment(userId, expectedAmount, teamName) {
    try {
      // Get pending manual payments
      const pendingPayments = await this.manualPaymentService.getPendingPayments();
      
      // Look for matching payment
      const matchingPayment = pendingPayments.find(payment => 
        payment.userId === userId &&
        Math.abs(payment.amount - expectedAmount) <= 1 && // Allow $1 variance
        payment.status === 'VERIFIED' &&
        !payment.processed &&
        (payment.context?.includes(teamName) || 
         payment.description?.toLowerCase().includes(teamName.toLowerCase()) ||
         payment.description?.toLowerCase().includes('bid') ||
         payment.description?.toLowerCase().includes('auction'))
      );

      return matchingPayment || null;
    } catch (error) {
      console.error('Error checking manual payments:', error);
      return null;
    }
  }

  /**
   * Find PayPal payment for user/amount/team
   */
  async findPayPalPayment(userId, expectedAmount, teamName) {
    try {
      // This would integrate with the existing PayPal service
      // For now, return null as the PayPal service integration would need custom implementation
      // based on the existing PayPal webhook and order tracking systems
      
      // TODO: Implement PayPal payment lookup
      // const paypalService = require('../payments/paypal');
      // return await paypalService.findPaymentForUser(userId, expectedAmount, teamName);
      
      return null;
    } catch (error) {
      console.error('Error checking PayPal payments:', error);
      return null;
    }
  }

  /**
   * Process payment confirmation for an auction
   */
  async processPaymentConfirmation(threadId, paymentData) {
    try {
      const { userId, amount, type, payment } = paymentData;
      
      // Mark payment as received in bidding system
      const success = biddingEnforcement.markPaymentReceived(threadId, userId, amount);
      
      if (!success) {
        console.warn(`Failed to mark payment as received for auction ${threadId}`);
        return;
      }

      // Mark the payment as processed in the payment system
      if (type === 'manual' && payment.id) {
        await this.manualPaymentService.markAsProcessed(
          payment.id, 
          `Bidding auction payment - Thread: ${threadId}`
        );
      }

      // Get the updated state and guild/thread for notifications
      const state = biddingState.getAuctionState(threadId);
      if (!state) {
        console.warn(`No auction state found for thread ${threadId} after payment confirmation`);
        return;
      }

      // Try to get the thread for notifications
      const client = require('../../index'); // Get bot client
      const guilds = client.guilds.cache;
      let thread = null;

      for (const guild of guilds.values()) {
        thread = guild.channels.cache.get(threadId);
        if (thread) break;
      }

      if (thread) {
        // Send payment confirmation to thread
        await this.sendPaymentConfirmation(thread, state, paymentData);
        
        // Update thread status
        await biddingEnforcement.updateThreadStatus(thread, state);
      }

      console.log(`💰 Payment confirmed for auction ${threadId}: ${userId} paid $${amount} via ${type}`);

      // Log the successful payment integration
      biddingState.logAdminAction(threadId, 'SYSTEM', 'payment_confirmed', {
        userId,
        amount,
        paymentType: type,
        paymentId: payment.id,
        processedAt: Date.now()
      });

    } catch (error) {
      console.error(`Error processing payment confirmation for auction ${threadId}:`, error);
      
      // Log the error
      biddingState.logError(threadId, error, {
        action: 'payment_confirmation',
        userId: paymentData.userId,
        amount: paymentData.amount
      });
    }
  }

  /**
   * Send payment confirmation message to auction thread
   */
  async sendPaymentConfirmation(thread, state, paymentData) {
    const { EmbedBuilder } = require('discord.js');
    
    const embed = new EmbedBuilder()
      .setTitle('💰 Payment Confirmed!')
      .setDescription(`Auction completed successfully!`)
      .setColor(0x00FF00)
      .addFields(
        { name: 'Winner', value: `<@${paymentData.userId}>`, inline: true },
        { name: 'Final Bid', value: `$${paymentData.amount}`, inline: true },
        { name: 'Team', value: state.teamName || 'Unknown Team', inline: true },
        { name: 'Payment Method', value: paymentData.type === 'manual' ? 'Manual' : 'PayPal', inline: true }
      )
      .setFooter({ text: 'Auction completed - team ownership will be updated shortly' })
      .setTimestamp();

    try {
      await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Failed to send payment confirmation to thread:', error);
    }
  }

  /**
   * Manually mark payment as received (for admin use)
   */
  async manualPaymentConfirmation(threadId, userId, amount, adminId) {
    try {
      const success = biddingEnforcement.markPaymentReceived(threadId, userId, amount);
      
      if (!success) {
        return { success: false, error: 'Failed to mark payment - auction not found or in wrong state' };
      }

      // Log admin action
      biddingState.logAdminAction(threadId, adminId, 'manual_payment_confirmation', {
        userId,
        amount,
        confirmedAt: Date.now()
      });

      console.log(`👮 Admin ${adminId} manually confirmed payment for auction ${threadId}: ${userId} paid $${amount}`);

      return { success: true };
    } catch (error) {
      console.error(`Error processing manual payment confirmation:`, error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get payment statistics for bidding auctions
   */
  getPaymentStats() {
    const completedAuctions = biddingState.getAuctionsByPhase('COMPLETED');
    const pendingPayments = biddingState.getAuctionsByPhase('PAYMENT_PENDING');
    const runnerupOffers = biddingState.getAuctionsByPhase('RUNNERUP_OFFER');

    const totalRevenue = completedAuctions.reduce((sum, auction) => 
      sum + (auction.winningBid || 0), 0);

    return {
      completedAuctions: completedAuctions.length,
      pendingPayments: pendingPayments.length,
      runnerupOffers: runnerupOffers.length,
      totalRevenue,
      averageWinningBid: completedAuctions.length > 0 ? 
        totalRevenue / completedAuctions.length : 0,
      isMonitoring: this.isMonitoring,
      lastCheck: new Date().toISOString()
    };
  }

  /**
   * Create payment request for auction winner
   */
  async createPaymentRequest(threadId, guildId, userId, amount, teamName) {
    try {
      // This would integrate with existing payment creation systems
      // For manual payments, we might create a pending payment record
      // For PayPal, we might generate a payment link
      
      console.log(`💳 Payment request created for auction ${threadId}: ${userId} needs to pay $${amount} for ${teamName}`);
      
      // Log the payment request
      biddingState.logAdminAction(threadId, 'SYSTEM', 'payment_request_created', {
        userId,
        amount,
        teamName,
        requestedAt: Date.now()
      });

      return { success: true, threadId, userId, amount };
    } catch (error) {
      console.error('Error creating payment request:', error);
      return { success: false, error: error.message };
    }
  }
}

module.exports = new BiddingPaymentIntegration();