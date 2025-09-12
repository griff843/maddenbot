/**
 * Auction Notification Management
 * Handles DMs and thread updates for bidding
 */

const { EmbedBuilder } = require('discord.js');

class AuctionNotificationManager {
  /**
   * Send outbid notification to user
   */
  static async sendOutbidNotification(client, outbidUserId, newBidderId, teamName, newBidAmount, previousBidAmount, threadId) {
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
   * Send sealed bid DM
   */
  static async sendSealedBidDM(client, userId, threadId, teamName, currentBid, minIncrement) {
    try {
      const user = await client.users.fetch(userId);
      
      const embed = new EmbedBuilder()
        .setTitle('🔒 Sealed Max-Bid Required')
        .setDescription(
          `The auction for **${teamName}** requires a sealed max-bid to resolve.\n\n` +
          `**Your current bid:** $${currentBid}\n` +
          `**Instructions:** Reply with your maximum bid amount (must be ≥ $${currentBid + minIncrement})\n` +
          `**Time limit:** 30 minutes\n\n` +
          `**Pricing:** Winner pays 2nd highest bid + $5 (sealed second-price auction)`
        )
        .setColor(0xFF6B00)
        .setFooter({ text: 'Reply to this DM with just your bid amount (e.g., "150")' })
        .setTimestamp();

      await user.send({ embeds: [embed] });
      console.log(`📧 Sealed bid DM sent to ${user.username} for ${teamName}`);
      
    } catch (error) {
      console.error(`Failed to send sealed bid DM to ${userId}:`, error);
    }
  }
  
  /**
   * Send auction completion notification
   */
  static async sendAuctionComplete(client, winnerId, teamName, winningBid, threadId) {
    try {
      const winner = await client.users.fetch(winnerId);
      
      const embed = new EmbedBuilder()
        .setTitle('🎉 Auction Won!')
        .setDescription(`Congratulations! You've won **${teamName}**!`)
        .setColor(0x00FF00)
        .addFields(
          { name: 'Winning Bid', value: `$${winningBid}`, inline: true },
          { name: 'Team', value: teamName, inline: true },
          { name: 'Next Steps', value: 'Payment processing will begin shortly', inline: false }
        )
        .setFooter({ text: 'You will receive payment instructions soon' })
        .setTimestamp();

      await winner.send({ embeds: [embed] });
      console.log(`🎉 Auction completion notification sent to ${winner.username}`);
      
    } catch (error) {
      console.error(`Failed to send completion notification to ${winnerId}:`, error);
    }
  }
  
  /**
   * Send payment deadline warning
   */
  static async sendPaymentDeadlineWarning(client, userId, teamName, amount, hoursRemaining) {
    try {
      const user = await client.users.fetch(userId);
      
      const embed = new EmbedBuilder()
        .setTitle('⏰ Payment Deadline Approaching')
        .setDescription(`Your payment deadline for **${teamName}** is approaching!`)
        .setColor(0xFF8800)
        .addFields(
          { name: 'Amount Due', value: `$${amount}`, inline: true },
          { name: 'Time Remaining', value: `${hoursRemaining} hours`, inline: true },
          { name: 'Warning', value: 'If payment is not received, the team may be offered to runner-ups', inline: false }
        )
        .setFooter({ text: 'Submit payment proof as soon as possible' })
        .setTimestamp();

      await user.send({ embeds: [embed] });
      console.log(`⏰ Payment deadline warning sent to ${user.username}`);
      
    } catch (error) {
      console.error(`Failed to send payment warning to ${userId}:`, error);
    }
  }
  
  /**
   * Send runner-up offer
   */
  static async sendRunnerUpOffer(client, userId, teamName, offerAmount, hoursToDecide) {
    try {
      const user = await client.users.fetch(userId);
      
      const embed = new EmbedBuilder()
        .setTitle('🥈 Runner-Up Opportunity!')
        .setDescription(`The winner of **${teamName}** didn't pay on time. You're being offered the team!`)
        .setColor(0x00AAFF)
        .addFields(
          { name: 'Your Bid', value: `$${offerAmount}`, inline: true },
          { name: 'Decision Time', value: `${hoursToDecide} hours`, inline: true },
          { name: 'Instructions', value: 'Reply to accept this offer and proceed with payment', inline: false }
        )
        .setFooter({ text: 'This is a limited-time offer' })
        .setTimestamp();

      await user.send({ embeds: [embed] });
      console.log(`🥈 Runner-up offer sent to ${user.username}`);
      
    } catch (error) {
      console.error(`Failed to send runner-up offer to ${userId}:`, error);
    }
  }
  
  /**
   * Update thread with auction status
   */
  static async updateThreadStatus(thread, state, timerManager, phaseManager) {
    const { AUCTION_PHASE, AuctionPhaseManager } = require('./auction-phases');
    
    const embed = new EmbedBuilder()
      .setTitle(`🏆 ${state.teamName || 'Team'} Auction`)
      .setColor(AuctionPhaseManager.getPhaseColor(state.phase))
      .setDescription(AuctionPhaseManager.getPhaseDescription(state.phase, state));

    // Add current bid info if active
    if (state.currentBid && state.currentBidder) {
      embed.addFields(
        { name: 'Current Bid', value: `$${state.currentBid}`, inline: true },
        { name: 'Current Leader', value: `<@${state.currentBidder}>`, inline: true }
      );
    }

    // Add phase-specific fields
    if (state.phase === AUCTION_PHASE.ACTIVE_BIDDING) {
      embed.addFields(
        { name: 'Window Status', value: timerManager.formatWindowMessage(), inline: false },
        { name: 'Min Next Bid', value: `$${(state.currentBid || 0) + 5}`, inline: true }
      );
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

    embed.setFooter({ text: AuctionPhaseManager.getPhaseFooter(state.phase) })
      .setTimestamp();

    try {
      await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Error updating thread status:', error);
    }
  }
}

module.exports = AuctionNotificationManager;