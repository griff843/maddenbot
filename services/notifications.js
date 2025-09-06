/**
 * Notification Service
 * Handles automated notifications and alerts
 */

const { EmbedBuilder } = require('discord.js');
const { getUserData } = require('../data/store');
const { CHANNELS } = require('../config');

class NotificationService {
    constructor() {
        this.client = null;
        this.enabled = true;
    }

    /**
     * Initialize with Discord client
     */
    initialize(client) {
        this.client = client;
        console.log('📬 Notification service initialized');
    }

    /**
     * Send DM to user
     */
    async sendDM(userId, embed) {
        if (!this.enabled || !this.client) return false;

        try {
            const user = await this.client.users.fetch(userId);
            if (!user) return false;

            await user.send({ embeds: [embed] });
            return true;
        } catch (error) {
            console.error(`Failed to DM user ${userId}:`, error.message);
            return false;
        }
    }

    /**
     * Notify user when outbid
     */
    async notifyOutbid(userId, bidData) {
        const embed = new EmbedBuilder()
            .setColor(0xFFA500)
            .setTitle('⚠️ You\'ve Been Outbid!')
            .setDescription(`You have been outbid for **${bidData.team}**`)
            .addFields(
                { name: 'Current Bid', value: `$${bidData.currentBid}`, inline: true },
                { name: 'Current Leader', value: `<@${bidData.currentBidder}>`, inline: true },
                { name: 'Time Remaining', value: bidData.timeRemaining || 'Unknown', inline: true }
            )
            .setFooter({ text: 'Place a higher bid to stay in the race!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify bid winner
     */
    async notifyBidWin(userId, bidData) {
        const embed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle('🎉 You Won the Bid!')
            .setDescription(`Congratulations! You won **${bidData.team}**`)
            .addFields(
                { name: 'Winning Bid', value: `$${bidData.winningBid}`, inline: true },
                { name: 'Team', value: bidData.team, inline: true },
                { name: 'Tier', value: bidData.tier, inline: true }
            )
            .setFooter({ text: 'Your team role has been assigned!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify bid loser
     */
    async notifyBidLoss(userId, bidData) {
        const embed = new EmbedBuilder()
            .setColor(0xFF0000)
            .setTitle('😔 Bid War Lost')
            .setDescription(`You lost the bid for **${bidData.team}**`)
            .addFields(
                { name: 'Winning Bid', value: `$${bidData.winningBid}`, inline: true },
                { name: 'Winner', value: `<@${bidData.winner}>`, inline: true }
            )
            .setFooter({ text: 'Check /teamstore for other available teams!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify upgrade limit warning (80% used)
     */
    async notifyUpgradeLimitWarning(userId, upgradeType, used, limit) {
        const percentage = Math.round((used / limit) * 100);
        
        const embed = new EmbedBuilder()
            .setColor(0xFFFF00)
            .setTitle('⚠️ Upgrade Limit Warning')
            .setDescription(`You're approaching your ${upgradeType} upgrade limit!`)
            .addFields(
                { name: 'Used', value: `${used}/${limit}`, inline: true },
                { name: 'Percentage', value: `${percentage}%`, inline: true },
                { name: 'Remaining', value: `${limit - used}`, inline: true }
            )
            .setFooter({ text: 'Plan your remaining upgrades carefully!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify trade approval needed (for commissioners)
     */
    async notifyTradeApproval(commissionerRole, tradeData) {
        if (!this.client) return false;

        try {
            // Find trades channel
            const channel = this.client.channels.cache.get(CHANNELS.trades);
            if (!channel) return false;

            const embed = new EmbedBuilder()
                .setColor(0x0099FF)
                .setTitle('🔄 Trade Approval Needed')
                .setDescription('A new trade requires commissioner approval')
                .addFields(
                    { name: 'Team 1', value: tradeData.team1, inline: true },
                    { name: 'Team 2', value: tradeData.team2, inline: true },
                    { name: 'Trade ID', value: tradeData.id, inline: false },
                    { name: 'Details', value: tradeData.details, inline: false }
                )
                .setFooter({ text: 'Use /approve-trade or /reject-trade' })
                .setTimestamp();

            await channel.send({
                content: `<@&${commissionerRole}>`,
                embeds: [embed]
            });

            return true;
        } catch (error) {
            console.error('Failed to notify trade approval:', error);
            return false;
        }
    }

    /**
     * Send weekly spending report
     */
    async sendWeeklyReport(userId) {
        const userData = getUserData(userId);
        
        const embed = new EmbedBuilder()
            .setColor(0x0099FF)
            .setTitle('📊 Weekly Spending Report')
            .setDescription(`Your spending summary for ${userData.team || 'No Team'}`)
            .addFields(
                { name: 'Total Spent', value: `$${userData.spent}`, inline: true },
                { name: 'Upgrades Purchased', value: Object.values(userData.upgradesUsed).reduce((a, b) => a + b, 0).toString(), inline: true },
                { name: 'Team Tier', value: userData.tier?.toUpperCase() || 'N/A', inline: true }
            )
            .setTimestamp();

        // Add upgrade breakdown
        const upgradeText = Object.entries(userData.upgradesUsed)
            .filter(([_, count]) => count > 0)
            .map(([type, count]) => `${type}: ${count}`)
            .join('\n');

        if (upgradeText) {
            embed.addFields({ name: 'Upgrade Breakdown', value: upgradeText, inline: false });
        }

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify team transfer
     */
    async notifyTeamTransfer(fromUserId, toUserId, teamName) {
        // Notify previous owner
        if (fromUserId) {
            const lossEmbed = new EmbedBuilder()
                .setColor(0xFF0000)
                .setTitle('🔄 Team Transferred')
                .setDescription(`Your team **${teamName}** has been transferred`)
                .addFields(
                    { name: 'New Owner', value: `<@${toUserId}>`, inline: true },
                    { name: 'Action By', value: 'Commissioner', inline: true }
                )
                .setFooter({ text: 'Contact a commissioner if you have questions' })
                .setTimestamp();

            await this.sendDM(fromUserId, lossEmbed);
        }

        // Notify new owner
        if (toUserId) {
            const gainEmbed = new EmbedBuilder()
                .setColor(0x00FF00)
                .setTitle('🎉 Team Received!')
                .setDescription(`You have been assigned **${teamName}**`)
                .addFields(
                    { name: 'Team', value: teamName, inline: true },
                    { name: 'Action By', value: 'Commissioner', inline: true }
                )
                .setFooter({ text: 'Your team role has been assigned!' })
                .setTimestamp();

            await this.sendDM(toUserId, gainEmbed);
        }
    }

    /**
     * Notify trade deadline approaching
     */
    async notifyTradeDeadline(userId, weeksRemaining) {
        const embed = new EmbedBuilder()
            .setColor(0xFFA500)
            .setTitle('⏰ Trade Deadline Approaching!')
            .setDescription(`Only **${weeksRemaining} week${weeksRemaining > 1 ? 's' : ''}** until the trade deadline!`)
            .addFields(
                { name: 'Deadline', value: `Week 10`, inline: true },
                { name: 'Current Week', value: `Week ${10 - weeksRemaining}`, inline: true }
            )
            .setFooter({ text: 'Complete your trades before it\'s too late!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Notify season reset
     */
    async notifySeasonReset(userId, newSeasonName) {
        const embed = new EmbedBuilder()
            .setColor(0x0099FF)
            .setTitle('🆕 New Season Started!')
            .setDescription(`**${newSeasonName}** has begun!`)
            .addFields(
                { name: 'Status', value: 'All teams and upgrades have been reset', inline: false },
                { name: 'Action Required', value: 'Use /teamstore to claim your team for the new season', inline: false }
            )
            .setFooter({ text: 'Good luck in the new season!' })
            .setTimestamp();

        return await this.sendDM(userId, embed);
    }

    /**
     * Broadcast to all users
     */
    async broadcastToAll(embed) {
        if (!this.client) return { sent: 0, failed: 0 };

        const results = { sent: 0, failed: 0 };
        const { dataStore } = require('../data/store');

        for (const userId of Object.keys(dataStore.users)) {
            try {
                const sent = await this.sendDM(userId, embed);
                if (sent) results.sent++;
                else results.failed++;
            } catch (error) {
                results.failed++;
            }
        }

        return results;
    }

    /**
     * Send reminder to commissioners
     */
    async sendCommissionerReminder(message) {
        if (!this.client) return false;

        try {
            const channel = this.client.channels.cache.get(CHANNELS.receipts);
            if (!channel) return false;

            const embed = new EmbedBuilder()
                .setColor(0xFFFF00)
                .setTitle('📋 Commissioner Reminder')
                .setDescription(message)
                .setTimestamp();

            await channel.send({
                content: `<@&${CHANNELS.commissioner}>`,
                embeds: [embed]
            });

            return true;
        } catch (error) {
            console.error('Failed to send commissioner reminder:', error);
            return false;
        }
    }
}

// Singleton instance
const notificationService = new NotificationService();

module.exports = notificationService;