/**
 * FIXED Bidding Enforcement System
 * Addresses the notification spam and implements proper 3-round, 2-hour response logic
 */

const { EmbedBuilder } = require('discord.js');
const biddingState = require('./state');

class FixedBiddingEnforcement {
  constructor() {
    this.activeTimers = new Map(); // Per-user response timers
    this.auctionTimers = new Map(); // Per-auction end timers
    this.userCooldowns = new Map(); // Anti-spam cooldowns
    
    // Fixed bidding rules
    this.config = {
      maxRounds: 3,                    // Maximum 3 rounds
      responseTimeHours: 2,            // 2 hours to respond when outbid
      minIncrement: 5,                 // $5 minimum increment
      finalOfferTimeHours: 1,          // 1 hour for final offers
      paymentDeadlineHours: 2          // 2 hours to pay after winning
    };
  }

  /**
   * Process a new bid - FIXED VERSION
   */
  async processBid(threadId, userId, amount, thread) {
    const state = biddingState.getAuctionState(threadId);
    if (!state) {
      return { success: false, error: 'No active auction found' };
    }

    console.log(`🎯 Processing bid: ${userId} bids $${amount} for ${state.teamName}`);

    // 1. Basic validation
    if (amount < (state.currentBid || 0) + this.config.minIncrement) {
      return { 
        success: false, 
        error: `Minimum bid is $${(state.currentBid || 0) + this.config.minIncrement}` 
      };
    }

    // 2. Check if auction has reached max rounds
    if (state.roundCount >= this.config.maxRounds) {
      return { 
        success: false, 
        error: `Auction has reached maximum ${this.config.maxRounds} rounds. Final offers only.` 
      };
    }

    // 3. Update auction state
    const previousBidder = state.currentBidder;
    const previousBid = state.currentBid;
    
    state.currentBid = amount;
    state.currentBidder = userId;
    state.lastBidAt = Date.now();
    
    // Initialize bid history if needed
    if (!state.bidHistory) {
      state.bidHistory = [];
    }
    
    // Add to bid history
    state.bidHistory.push({
      userId,
      amount,
      timestamp: Date.now(),
      round: state.roundCount + 1
    });

    // Count rounds (each back-and-forth between different users)
    if (previousBidder && previousBidder !== userId) {
      state.roundCount = (state.roundCount || 0) + 1;
      console.log(`📈 Round ${state.roundCount} complete`);
    }

    // Save state
    biddingState.updateAuctionState(threadId, state);

    // 4. Handle notifications - FIXED LOGIC
    await this.handleBidNotifications(threadId, thread, state, previousBidder, previousBid, userId, amount);

    // 5. Handle round limits and timers
    if (state.roundCount >= this.config.maxRounds) {
      await this.startFinalOffers(threadId, thread, state);
    } else if (previousBidder && previousBidder !== userId) {
      await this.startResponseTimer(threadId, previousBidder, thread, state);
    }

    // 6. Update thread status
    await this.updateThreadStatus(thread, state);

    return { success: true };
  }

  /**
   * Handle bid notifications - ONLY SEND NECESSARY DMs
   */
  async handleBidNotifications(threadId, thread, state, previousBidder, previousBid, newBidderId, newBid) {
    try {
      // ONLY send DM to the person who was outbid
      if (previousBidder && previousBidder !== newBidderId) {
        const outbidUser = await thread.client.users.fetch(previousBidder);
        const newBidder = await thread.client.users.fetch(newBidderId);
        
        const embed = new EmbedBuilder()
          .setTitle('⚠️ You\'ve Been Outbid!')
          .setDescription(`Your bid for **${state.teamName}** has been surpassed!`)
          .setColor(0xFF6B00)
          .addFields(
            { name: 'Your Bid', value: `$${previousBid}`, inline: true },
            { name: 'New High Bid', value: `$${newBid}`, inline: true },
            { name: 'Outbid By', value: newBidder.username, inline: true },
            { name: '⏰ Response Time', value: '2 hours to counter-bid', inline: false },
            { name: 'Round', value: `${state.roundCount + 1}/${this.config.maxRounds}`, inline: true }
          )
          .setFooter({ text: 'Use /bid place to counter-bid within 2 hours' })
          .setTimestamp();

        await outbidUser.send({ embeds: [embed] });
        console.log(`📧 Outbid notification sent to ${outbidUser.username}`);
      }

      // Update thread (no DMs, just thread update)
      await thread.send({
        content: `🎯 **New Bid:** <@${newBidderId}> bids $${newBid}\n` +
                `📊 **Round:** ${state.roundCount + 1}/${this.config.maxRounds}\n` +
                `⏰ **Response Time:** ${previousBidder ? '2 hours' : 'Ongoing'}`
      });

    } catch (error) {
      console.error('Error sending bid notifications:', error);
    }
  }

  /**
   * Start 2-hour response timer for outbid user
   */
  async startResponseTimer(threadId, outbidUserId, thread, state) {
    const timerId = `response_${threadId}_${outbidUserId}`;
    
    // Clear any existing timer for this user
    if (this.activeTimers.has(timerId)) {
      clearTimeout(this.activeTimers.get(timerId));
    }

    // Set 2-hour response timer
    const timer = setTimeout(async () => {
      await this.handleResponseTimeout(threadId, outbidUserId, thread, state);
    }, this.config.responseTimeHours * 60 * 60 * 1000);

    this.activeTimers.set(timerId, timer);
    console.log(`⏰ Response timer set for ${outbidUserId}: 2 hours`);
  }

  /**
   * Handle response timeout - user didn't bid in 2 hours
   */
  async handleResponseTimeout(threadId, timeoutUserId, thread, state) {
    console.log(`⏰ Response timeout: ${timeoutUserId} didn't respond in 2 hours`);
    
    // Remove from active participants (they're out)
    // The current high bidder remains and auction continues
    await thread.send({
      content: `⏰ <@${timeoutUserId}> didn't respond within 2 hours and is out of the auction.\n` +
              `🏆 <@${state.currentBidder}> remains the highest bidder.`
    });

    // Check if we should end the auction
    const activeParticipants = this.getActiveParticipants(state);
    if (activeParticipants.length <= 1) {
      await this.endAuction(threadId, thread, state);
    }
  }

  /**
   * Start final offers period (after 3 rounds)
   */
  async startFinalOffers(threadId, thread, state) {
    console.log(`🏁 Starting final offers for ${state.teamName}`);
    
    state.phase = 'FINAL_OFFERS';
    state.finalOffersStartAt = Date.now();
    biddingState.updateAuctionState(threadId, state);

    // Send final offer notification to ALL participants (this is appropriate)
    const participants = this.getActiveParticipants(state);
    
    const embed = new EmbedBuilder()
      .setTitle('🏁 Final Offers Period')
      .setDescription(`The auction for **${state.teamName}** has reached ${this.config.maxRounds} rounds!`)
      .setColor(0xFF8800)
      .addFields(
        { name: 'Current High Bid', value: `$${state.currentBid}`, inline: true },
        { name: 'Current Leader', value: `<@${state.currentBidder}>`, inline: true },
        { name: 'Final Offer Time', value: `${this.config.finalOfferTimeHours} hour`, inline: true },
        { name: 'Instructions', value: 'Place your highest and final bid now!', inline: false }
      )
      .setFooter({ text: 'This is your last chance to bid!' })
      .setTimestamp();

    // Send to thread
    await thread.send({ embeds: [embed] });

    // Send DM to all participants (appropriate for final offers)
    for (const participantId of participants) {
      try {
        const user = await thread.client.users.fetch(participantId);
        await user.send({ embeds: [embed] });
        console.log(`📧 Final offer notification sent to ${user.username}`);
      } catch (error) {
        console.error(`Failed to send final offer DM to ${participantId}:`, error);
      }
    }

    // Set timer to end final offers
    const timerId = `final_${threadId}`;
    const timer = setTimeout(async () => {
      await this.endAuction(threadId, thread, state);
    }, this.config.finalOfferTimeHours * 60 * 60 * 1000);

    this.auctionTimers.set(timerId, timer);
  }

  /**
   * End the auction and declare winner
   */
  async endAuction(threadId, thread, state) {
    console.log(`🎉 Ending auction for ${state.teamName}`);
    
    state.phase = 'COMPLETED';
    state.completedAt = Date.now();
    state.winnerId = state.currentBidder;
    state.winningBid = state.currentBid;
    
    biddingState.updateAuctionState(threadId, state);

    // Clear all timers for this auction
    this.clearAuctionTimers(threadId);

    // Send winner notification (ONLY to winner)
    if (state.winnerId) {
      const winner = await thread.client.users.fetch(state.winnerId);
      
      const winnerEmbed = new EmbedBuilder()
        .setTitle('🎉 Auction Won!')
        .setDescription(`Congratulations! You've won **${state.teamName}**!`)
        .setColor(0x00FF00)
        .addFields(
          { name: 'Winning Bid', value: `$${state.winningBid}`, inline: true },
          { name: 'Payment Deadline', value: '2 hours', inline: true },
          { name: 'Next Steps', value: 'Payment processing will begin shortly', inline: false }
        )
        .setFooter({ text: 'You will receive payment instructions soon' })
        .setTimestamp();

      await winner.send({ embeds: [winnerEmbed] });
      console.log(`🎉 Winner notification sent to ${winner.username}`);

      // Start payment deadline
      await this.startPaymentDeadline(threadId, state.winnerId, state.winningBid, thread);
    }

    // Update thread with final results
    await thread.send({
      content: `🏆 **Auction Complete!**\n\n` +
              `**Winner:** <@${state.winnerId}>\n` +
              `**Winning Bid:** $${state.winningBid}\n` +
              `**Total Rounds:** ${state.roundCount}\n\n` +
              `Payment deadline: 2 hours from now.`
    });
  }

  /**
   * Start payment deadline for winner
   */
  async startPaymentDeadline(threadId, winnerId, amount, thread) {
    const bidPaymentManager = require('../bid-payment-manager');
    
    try {
      const result = await bidPaymentManager.startBidPaymentDeadline(
        winnerId, 
        thread.name.replace(' Bid War', ''), 
        amount, 
        threadId, 
        thread.guild
      );
      
      if (result.success) {
        console.log(`⏰ Payment deadline started for ${winnerId}: 2 hours`);
      }
    } catch (error) {
      console.error('Error starting payment deadline:', error);
    }
  }

  /**
   * Get active participants from bid history
   */
  getActiveParticipants(state) {
    if (!state.bidHistory) return [];
    
    const participants = new Set();
    state.bidHistory.forEach(bid => {
      participants.add(bid.userId);
    });
    
    return Array.from(participants);
  }

  /**
   * Update thread status embed
   */
  async updateThreadStatus(thread, state) {
    const embed = new EmbedBuilder()
      .setTitle(`🏆 ${state.teamName} Auction`)
      .setColor(state.phase === 'COMPLETED' ? 0x00FF00 : 0x0099FF)
      .setDescription(this.getPhaseDescription(state));

    if (state.currentBid && state.currentBidder) {
      embed.addFields(
        { name: 'Current High Bid', value: `$${state.currentBid}`, inline: true },
        { name: 'Current Leader', value: `<@${state.currentBidder}>`, inline: true },
        { name: 'Round', value: `${state.roundCount}/${this.config.maxRounds}`, inline: true }
      );
    }

    // Recent bid history (last 3 bids)
    if (state.bidHistory && state.bidHistory.length > 0) {
      const recentBids = state.bidHistory
        .slice(-3)
        .reverse()
        .map(bid => `<@${bid.userId}>: $${bid.amount}`)
        .join('\n');
      
      embed.addFields({ name: 'Recent Bids', value: recentBids, inline: false });
    }

    embed.setFooter({ text: this.getPhaseFooter(state.phase) })
      .setTimestamp();

    try {
      // Just update, don't send multiple messages
      // await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Error updating thread status:', error);
    }
  }

  /**
   * Get phase description
   */
  getPhaseDescription(state) {
    switch (state.phase) {
      case 'ACTIVE':
        return `Bidding is active. Current round ${state.roundCount}/${this.config.maxRounds}.`;
      case 'FINAL_OFFERS':
        return `Final offers period! Last chance to bid.`;
      case 'COMPLETED':
        return `Auction completed. Winner: <@${state.winnerId}>`;
      default:
        return 'Auction in progress.';
    }
  }

  /**
   * Get phase footer
   */
  getPhaseFooter(phase) {
    switch (phase) {
      case 'ACTIVE':
        return 'Use /bid place to submit your bid';
      case 'FINAL_OFFERS':
        return 'Final offers only - auction ending soon';
      case 'COMPLETED':
        return 'Auction completed - payment processing';
      default:
        return 'Auction in progress';
    }
  }

  /**
   * Clear all timers for an auction
   */
  clearAuctionTimers(threadId) {
    // Clear response timers
    for (const [timerId, timer] of this.activeTimers.entries()) {
      if (timerId.includes(threadId)) {
        clearTimeout(timer);
        this.activeTimers.delete(timerId);
      }
    }

    // Clear auction timers
    const finalTimer = `final_${threadId}`;
    if (this.auctionTimers.has(finalTimer)) {
      clearTimeout(this.auctionTimers.get(finalTimer));
      this.auctionTimers.delete(finalTimer);
    }

    console.log(`🧹 Cleared all timers for auction ${threadId}`);
  }

  /**
   * Cleanup old data
   */
  cleanup() {
    console.log(`🧹 Cleaned up ${this.activeTimers.size + this.auctionTimers.size} bidding timers`);
    
    this.activeTimers.forEach(timer => clearTimeout(timer));
    this.activeTimers.clear();
    
    this.auctionTimers.forEach(timer => clearTimeout(timer));
    this.auctionTimers.clear();
  }
}

module.exports = new FixedBiddingEnforcement();