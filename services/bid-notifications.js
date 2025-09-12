/**
 * Bid Notifications Service
 * 
 * Manages all participant notifications for the enhanced bidding system:
 * - Bid war start notifications
 * - New bid alerts to all participants
 * - Round warning notifications (1h, 15min, 5min)
 * - Anti-sniping extension alerts
 * - Bid war completion notifications
 * - Challenge period notifications
 */

const { EmbedBuilder } = require('discord.js');
const { loadData, saveData } = require('./storage');
const { teamUtils } = require('../data/teams');
const config = require('../config');

class BidNotificationService {
  constructor() {
    this.userPreferences = loadData('notification-preferences') || {};
  }

  /**
   * Notify participants when a bid war starts
   * @param {object} bidWar - Bid war object
   * @param {object} guild - Discord guild object
   */
  async notifyBidWarStart(bidWar, guild) {
    try {
      const teamColor = teamUtils.getTeamColor(bidWar.teamKey);
      
      const embed = new EmbedBuilder()
        .setTitle(`🔥 Bid War Started!`)
        .setDescription(`A bid war has started for **${bidWar.teamKey}**`)
        .setColor(teamColor)
        .addFields(
          { name: 'Starting Bid', value: `$${bidWar.currentBid}`, inline: true },
          { name: 'Current Leader', value: `<@${bidWar.currentBidder}>`, inline: true },
          { name: 'Round Duration', value: '4 hours', inline: true },
          { name: 'Round Ends', value: `<t:${Math.floor(bidWar.currentRoundEnds / 1000)}:R>`, inline: true },
          { name: 'Min Increment', value: `$${bidWar.minIncrement}`, inline: true },
          { name: 'Thread', value: `<#${bidWar.threadId}>`, inline: true }
        );

      if (bidWar.previousOwner && bidWar.type === 'CHALLENGE') {
        embed.addFields({ 
          name: 'Challenging Owner', 
          value: `<@${bidWar.previousOwner}>`, 
          inline: false 
        });
      }

      embed.setFooter({ text: 'Use /bid place <team> <amount> to participate!' });
      embed.setTimestamp();

      // Send to thread
      const thread = guild.channels.cache.get(bidWar.threadId);
      if (thread) {
        await thread.send({ embeds: [embed] });
      }

      // Direct message participants (if they have DMs enabled)
      for (const participantId of bidWar.participants) {
        if (this.shouldReceiveNotification(participantId, 'bid_war_start')) {
          try {
            const user = await guild.client.users.fetch(participantId);
            await user.send({ embeds: [embed] });
            console.log(`📤 Sent bid war start notification to ${user.tag}`);
          } catch (error) {
            console.log(`❌ Could not DM ${participantId} about bid war start: ${error.message}`);
          }
        }
      }

      // Update notification tracking
      bidWar.notificationsSent.bidWarStart = bidWar.participants.slice();

    } catch (error) {
      console.error('Error sending bid war start notifications:', error);
    }
  }

  /**
   * Notify participants of a new bid
   * @param {object} bidWar - Updated bid war object
   * @param {string} bidderId - User ID of the new bidder
   * @param {number} amount - Bid amount
   * @param {object} guild - Discord guild object
   * @param {boolean} wasAntiSnipeExtension - Whether this triggered an extension
   */
  async notifyNewBid(bidWar, bidderId, amount, guild, wasAntiSnipeExtension = false) {
    try {
      const teamColor = teamUtils.getTeamColor(bidWar.teamKey);
      
      const embed = new EmbedBuilder()
        .setTitle(`💰 New Bid on ${bidWar.teamKey}`)
        .setColor(teamColor)
        .addFields(
          { name: 'New Bid', value: `$${amount}`, inline: true },
          { name: 'Bidder', value: `<@${bidderId}>`, inline: true },
          { name: 'Round', value: `${bidWar.roundNumber}/${bidWar.totalRounds}`, inline: true },
          { name: 'Round Ends', value: `<t:${Math.floor(bidWar.currentRoundEnds / 1000)}:R>`, inline: true },
          { name: 'Min Next Bid', value: `$${amount + bidWar.minIncrement}`, inline: true },
          { name: 'Extensions Used', value: `${bidWar.antiSnipeExtensions}/${bidWar.maxExtensions}`, inline: true }
        );

      if (wasAntiSnipeExtension) {
        embed.addFields({ 
          name: '⏰ Anti-Snipe Extension', 
          value: `Round extended by 15 minutes!`, 
          inline: false 
        });
        embed.setDescription(`**${bidWar.teamKey}** - Anti-sniping protection triggered!`);
      }

      embed.setTimestamp();

      // Send to thread
      const thread = guild.channels.cache.get(bidWar.threadId);
      if (thread) {
        const message = wasAntiSnipeExtension 
          ? `⏰ **ANTI-SNIPE EXTENSION!** Round extended by 15 minutes due to late bid.`
          : `💰 New bid from <@${bidderId}>!`;
        
        await thread.send({ content: message, embeds: [embed] });
      }

      // Notify other participants (exclude the bidder)
      const toNotify = bidWar.participants.filter(id => 
        id !== bidderId && this.shouldReceiveNotification(id, 'new_bid')
      );

      for (const participantId of toNotify) {
        try {
          const user = await guild.client.users.fetch(participantId);
          await user.send({ embeds: [embed] });
          console.log(`📤 Sent new bid notification to ${user.tag}`);
        } catch (error) {
          console.log(`❌ Could not DM ${participantId} about new bid: ${error.message}`);
        }
      }

      // Update notification tracking
      if (!bidWar.notificationsSent.newBid) {
        bidWar.notificationsSent.newBid = [];
      }
      bidWar.notificationsSent.newBid.push({
        bidder: bidderId,
        amount: amount,
        notifiedUsers: toNotify,
        timestamp: Date.now(),
        wasExtension: wasAntiSnipeExtension
      });

    } catch (error) {
      console.error('Error sending new bid notifications:', error);
    }
  }

  /**
   * Send warning notifications before round ends
   * @param {string} bidWarId - Bid war identifier
   * @param {string} warningType - Type of warning ('hour_warning', 'final_warning', 'urgent_warning')
   */
  async sendWarningNotification(bidWarId, warningType) {
    try {
      const enhancedBidding = require('./enhanced-bidding');
      const bidWar = enhancedBidding.getBidWar(bidWarId);
      
      if (!bidWar) {
        console.error(`Bid war not found for warning notification: ${bidWarId}`);
        return;
      }

      const teamColor = teamUtils.getTeamColor(bidWar.teamKey);
      
      let warningTitle, warningMessage, warningIcon;
      
      switch (warningType) {
        case 'hour_warning':
          warningTitle = '⏰ 1 Hour Remaining';
          warningMessage = 'Less than 1 hour remaining in this bidding round!';
          warningIcon = '⏰';
          break;
        case 'final_warning':
          warningTitle = '⚠️ Final Warning - 15 Minutes';
          warningMessage = 'Only 15 minutes remaining! Place your final bids now!';
          warningIcon = '⚠️';
          break;
        case 'urgent_warning':
          warningTitle = '🚨 URGENT - 5 Minutes Left';
          warningMessage = 'FINAL 5 MINUTES! This round is about to end!';
          warningIcon = '🚨';
          break;
        default:
          return;
      }

      const embed = new EmbedBuilder()
        .setTitle(`${warningIcon} ${warningTitle}`)
        .setDescription(`**${bidWar.teamKey}** - ${warningMessage}`)
        .setColor(warningType === 'urgent_warning' ? 0xFF0000 : teamColor)
        .addFields(
          { name: 'Current Bid', value: `$${bidWar.currentBid}`, inline: true },
          { name: 'Current Leader', value: `<@${bidWar.currentBidder}>`, inline: true },
          { name: 'Round Ends', value: `<t:${Math.floor(bidWar.currentRoundEnds / 1000)}:R>`, inline: true },
          { name: 'Min Next Bid', value: `$${bidWar.currentBid + bidWar.minIncrement}`, inline: true },
          { name: 'Round', value: `${bidWar.roundNumber}/${bidWar.totalRounds}`, inline: true },
          { name: 'Thread', value: `<#${bidWar.threadId}>`, inline: true }
        );

      if (bidWar.status === 'FINAL_ROUND') {
        embed.addFields({ 
          name: '🏁 Final Round', 
          value: 'This is the last round - winner will be determined!', 
          inline: false 
        });
      }

      embed.setTimestamp();

      // Send to thread
      const guild = require('../index').guilds.cache.first(); // Get guild reference
      if (guild) {
        const thread = guild.channels.cache.get(bidWar.threadId);
        if (thread) {
          await thread.send({ content: `@here ${warningMessage}`, embeds: [embed] });
        }

        // Notify participants based on their preferences
        const notificationKey = warningType.replace('_warning', '_warnings');
        const toNotify = bidWar.participants.filter(id => 
          this.shouldReceiveNotification(id, notificationKey)
        );

        for (const participantId of toNotify) {
          try {
            const user = await guild.client.users.fetch(participantId);
            await user.send({ embeds: [embed] });
            console.log(`📤 Sent ${warningType} to ${user.tag}`);
          } catch (error) {
            console.log(`❌ Could not DM ${participantId} about ${warningType}: ${error.message}`);
          }
        }

        // Update notification tracking
        const trackingKey = warningType.replace('_', '');
        if (!bidWar.notificationsSent[trackingKey]) {
          bidWar.notificationsSent[trackingKey] = [];
        }
        bidWar.notificationsSent[trackingKey] = toNotify;
      }

    } catch (error) {
      console.error(`Error sending ${warningType} notification:`, error);
    }
  }

  /**
   * Notify about challenge period start
   * @param {string} teamKey - Team name
   * @param {string} ownerId - Team owner user ID
   * @param {number} challengeEndTime - When challenge period ends
   * @param {object} guild - Discord guild object
   */
  async notifyChallengeperiodStart(teamKey, ownerId, challengeEndTime, guild) {
    try {
      const teamColor = teamUtils.getTeamColor(teamKey);
      
      const embed = new EmbedBuilder()
        .setTitle(`⏳ Challenge Period Started`)
        .setDescription(`**${teamKey}** has entered a 24-hour challenge period`)
        .setColor(teamColor)
        .addFields(
          { name: 'New Owner', value: `<@${ownerId}>`, inline: true },
          { name: 'Challenge Period Ends', value: `<t:${Math.floor(challengeEndTime / 1000)}:R>`, inline: true },
          { name: 'Status', value: 'Open for challenges', inline: true }
        );

      embed.addFields({ 
        name: 'How to Challenge', 
        value: 'Use `/bid challenge ${teamKey} <amount>` to challenge this claim!', 
        inline: false 
      });

      embed.setFooter({ text: 'If no challenges are received, ownership will be confirmed automatically.' });
      embed.setTimestamp();

      // Send to general announcement channel
      const announcementChannelId = config.getChannel('BID_WARS_CHANNEL_ID');
      if (announcementChannelId) {
        const channel = guild.channels.cache.get(announcementChannelId);
        if (channel) {
          await channel.send({ embeds: [embed] });
        }
      }

      console.log(`📢 Challenge period announced for ${teamKey} owned by ${ownerId}`);

    } catch (error) {
      console.error('Error sending challenge period notification:', error);
    }
  }

  /**
   * Notify about bid war completion
   * @param {object} bidWar - Completed bid war object
   * @param {string} winner - Winner user ID
   * @param {number} winningBid - Final bid amount
   * @param {object} guild - Discord guild object
   */
  async notifyBidWarComplete(bidWar, winner, winningBid, guild) {
    try {
      const teamColor = teamUtils.getTeamColor(bidWar.teamKey);
      
      const embed = new EmbedBuilder()
        .setTitle(`🏆 Bid War Complete!`)
        .setDescription(`**${bidWar.teamKey}** has been won!`)
        .setColor(0x00FF00) // Green for success
        .addFields(
          { name: 'Winner', value: `<@${winner}>`, inline: true },
          { name: 'Winning Bid', value: `$${winningBid}`, inline: true },
          { name: 'Total Rounds', value: `${bidWar.roundNumber}`, inline: true },
          { name: 'Total Bids', value: `${bidWar.bidHistory.length}`, inline: true },
          { name: 'Duration', value: this.formatDuration(bidWar.startedAt, Date.now()), inline: true },
          { name: 'Participants', value: `${bidWar.participants.length}`, inline: true }
        );

      if (bidWar.previousOwner) {
        embed.addFields({ 
          name: 'Previous Owner', 
          value: `<@${bidWar.previousOwner}>`, 
          inline: false 
        });
      }

      embed.setTimestamp();

      // Send to thread
      const thread = guild.channels.cache.get(bidWar.threadId);
      if (thread) {
        await thread.send({ content: `🎉 Congratulations <@${winner}>!`, embeds: [embed] });
      }

      // Send to main channel
      const channelId = config.getChannel('BID_WARS_CHANNEL_ID');
      if (channelId) {
        const channel = guild.channels.cache.get(channelId);
        if (channel) {
          await channel.send({ embeds: [embed] });
        }
      }

      // Notify all participants
      for (const participantId of bidWar.participants) {
        if (this.shouldReceiveNotification(participantId, 'bid_completion')) {
          try {
            const user = await guild.client.users.fetch(participantId);
            const personalEmbed = embed.setFooter({ 
              text: participantId === winner 
                ? 'Congratulations! Please complete payment to claim your team.'
                : 'Better luck next time! Thank you for participating.'
            });
            await user.send({ embeds: [personalEmbed] });
            console.log(`📤 Sent completion notification to ${user.tag}`);
          } catch (error) {
            console.log(`❌ Could not DM ${participantId} about bid completion: ${error.message}`);
          }
        }
      }

    } catch (error) {
      console.error('Error sending bid completion notifications:', error);
    }
  }

  /**
   * Check if user should receive a specific type of notification
   * @param {string} userId - User ID
   * @param {string} notificationType - Type of notification
   * @returns {boolean}
   */
  shouldReceiveNotification(userId, notificationType) {
    const preferences = this.userPreferences[userId];
    
    if (!preferences) {
      // Default: all notifications enabled
      return true;
    }

    // Check specific preference
    if (preferences[notificationType] !== undefined) {
      return preferences[notificationType];
    }

    // Check global DM preference
    if (preferences.enableDMs !== undefined) {
      return preferences.enableDMs;
    }

    // Default to enabled
    return true;
  }

  /**
   * Update user notification preferences
   * @param {string} userId - User ID
   * @param {object} preferences - New preferences
   */
  updateUserPreferences(userId, preferences) {
    if (!this.userPreferences[userId]) {
      this.userPreferences[userId] = {};
    }

    this.userPreferences[userId] = {
      ...this.userPreferences[userId],
      ...preferences,
      updatedAt: Date.now()
    };

    saveData('notification-preferences', this.userPreferences);
    console.log(`✅ Updated notification preferences for ${userId}`);
  }

  /**
   * Get user notification preferences
   * @param {string} userId - User ID
   * @returns {object} User preferences
   */
  getUserPreferences(userId) {
    return this.userPreferences[userId] || {
      enableDMs: true,
      bid_war_start: true,
      new_bid: true,
      hour_warnings: true,
      final_warnings: true,
      urgent_warnings: true,
      bid_completion: true
    };
  }

  /**
   * Format duration for display
   * @param {number} start - Start timestamp
   * @param {number} end - End timestamp
   * @returns {string} Formatted duration
   */
  formatDuration(start, end) {
    const duration = end - start;
    const hours = Math.floor(duration / (1000 * 60 * 60));
    const minutes = Math.floor((duration % (1000 * 60 * 60)) / (1000 * 60));
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    } else {
      return `${minutes}m`;
    }
  }

  /**
   * Send test notification to user
   * @param {string} userId - User ID
   * @param {object} guild - Discord guild object
   */
  async sendTestNotification(userId, guild) {
    try {
      const user = await guild.client.users.fetch(userId);
      const embed = new EmbedBuilder()
        .setTitle('🧪 Test Notification')
        .setDescription('This is a test notification from the Enhanced Bidding System.')
        .setColor(0x0099FF)
        .addFields({ 
          name: 'Status', 
          value: 'If you can see this message, your DM notifications are working!', 
          inline: false 
        })
        .setTimestamp();

      await user.send({ embeds: [embed] });
      console.log(`📤 Sent test notification to ${user.tag}`);
      return true;
    } catch (error) {
      console.error(`❌ Could not send test notification to ${userId}: ${error.message}`);
      return false;
    }
  }

  /**
   * Get notification statistics
   */
  getNotificationStats() {
    const totalUsers = Object.keys(this.userPreferences).length;
    const dmsEnabled = Object.values(this.userPreferences).filter(p => p.enableDMs !== false).length;
    
    return {
      totalUsers: totalUsers,
      dmsEnabled: dmsEnabled,
      dmsDisabled: totalUsers - dmsEnabled,
      hasPreferences: totalUsers
    };
  }
}

module.exports = new BidNotificationService();