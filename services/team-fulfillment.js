const { EmbedBuilder } = require('discord.js');
const { PendingOrderService, PENDING_ORDER_STATUS } = require('./pending-orders');
const teamService = require('./teams');
const walletService = require('./wallet');
const { teamUtils } = require('../data/teams');
const config = require('../config');

/**
 * Team Fulfillment Service
 * Handles fulfillment of team claims after payment confirmation
 * Integrates with the existing fulfillment pipeline
 */

class TeamFulfillmentService {
  constructor() {
    this.pendingOrderService = new PendingOrderService();
    this.TEST_MODE = process.env.TEST_MODE === 'true';
  }

  /**
   * Fulfill a team claim order after payment verification
   * @param {string} orderId - Pending order ID
   * @param {Object} guild - Discord guild
   * @param {Object} paymentData - Payment verification data
   * @returns {Object} Fulfillment result
   */
  async fulfillTeamClaim(orderId, guild, paymentData = {}) {
    try {
      // Get pending order
      const order = await this.pendingOrderService.getOrderById(orderId);
      if (!order) {
        throw new Error(`Pending order not found: ${orderId}`);
      }

      if (order.status !== PENDING_ORDER_STATUS.VERIFIED) {
        throw new Error(`Order ${orderId} is not verified (status: ${order.status})`);
      }

      // Validate that team is still available (in case something changed)
      if (!teamService.isTeamAvailable(order.teamKey)) {
        const currentOwner = teamService.getTeamOwnership()[order.teamKey]?.ownerId;
        if (currentOwner !== order.userId) {
          throw new Error(`Team ${order.teamKey} is no longer available or already owned by someone else`);
        }
      }

      // Re-execute team claim (this should succeed since team was already claimed in pending state)
      const claimResult = await teamService.claimTeam(order.userId, order.teamKey, guild);
      
      if (!claimResult.success) {
        // If claim fails now, it might be because it's already claimed by this user
        // Check if this user already owns this team
        const currentTeam = teamService.getUserTeam(order.userId);
        if (currentTeam === order.teamKey) {
          // User already owns the team, continue with fulfillment
          if (this.TEST_MODE) {
            console.log(`[TEST] User ${order.userId} already owns team ${order.teamKey}, continuing fulfillment`);
          }
        } else {
          throw new Error(`Failed to claim team ${order.teamKey}: ${claimResult.error}`);
        }
      }

      // Add to prize pool
      const contribution = walletService.addToPrizePool(
        order.userId,
        order.amount,
        'Team Claim',
        order.teamKey
      );

      // Generate receipt
      const receiptResult = await this.generateTeamClaimReceipt(guild, order, paymentData);

      // Update prize pool display
      await walletService.updatePrizePoolDisplay(guild);

      // Mark order as fulfilled
      await this.pendingOrderService.updateOrderStatus(orderId, PENDING_ORDER_STATUS.FULFILLED, {
        fulfilledAt: new Date().toISOString(),
        fulfillmentData: {
          contribution: contribution,
          receiptPosted: receiptResult.posted,
          paymentData: paymentData
        }
      });

      // Notify user of successful fulfillment
      await this.notifyUserFulfillment(guild, order, {
        success: true,
        receiptPosted: receiptResult.posted
      });

      if (this.TEST_MODE) {
        console.log(`[TEST] Fulfilled team claim order ${orderId} for team ${order.teamKey}`);
      }

      return {
        success: true,
        orderId: orderId,
        teamKey: order.teamKey,
        userId: order.userId,
        amount: order.amount,
        contribution: contribution,
        receiptResult: receiptResult
      };

    } catch (error) {
      console.error(`Error fulfilling team claim ${orderId}:`, error);
      
      // Notify user of fulfillment failure
      try {
        const order = await this.pendingOrderService.getOrderById(orderId);
        if (order) {
          await this.notifyUserFulfillment(guild, order, {
            success: false,
            error: error.message
          });
        }
      } catch (notifyError) {
        console.error('Failed to notify user of fulfillment failure:', notifyError);
      }

      return {
        success: false,
        orderId: orderId,
        error: error.message
      };
    }
  }

  /**
   * Generate team claim receipt and post to receipts channel
   * @param {Object} guild - Discord guild
   * @param {Object} order - Fulfilled order
   * @param {Object} paymentData - Payment information
   * @returns {Object} Receipt generation result
   */
  async generateTeamClaimReceipt(guild, order, paymentData = {}) {
    try {
      const receiptChannelId = config.getChannel('RECEIPTS_CHANNEL_ID');
      if (!receiptChannelId) {
        throw new Error('Receipts channel not configured');
      }

      const receiptChannel = guild.channels.cache.get(receiptChannelId);
      if (!receiptChannel) {
        throw new Error('Receipts channel not found');
      }

      // Get team branding
      const teamLogo = teamUtils.getTeamLogo(order.teamKey);
      const teamColor = teamUtils.getTeamColor(order.teamKey);

      // Create receipt embed
      const embed = new EmbedBuilder()
        .setTitle('💳 Team Claimed — PAID')
        .setDescription(`**${order.teamName}** has been successfully claimed and paid for.`)
        .setColor(teamColor)
        .setThumbnail(teamLogo)
        .addFields(
          {
            name: '👤 User',
            value: `<@${order.userId}>`,
            inline: true
          },
          {
            name: '🏈 Team',
            value: `${order.teamName}`,
            inline: true
          },
          {
            name: '🏷️ Tier',
            value: order.tier,
            inline: true
          },
          {
            name: '💰 Amount',
            value: `$${order.amount}`,
            inline: true
          },
          {
            name: '📝 Order ID',
            value: order.id.split('-')[0],
            inline: true
          },
          {
            name: '👑 Role Assigned',
            value: teamService.generateRoleName(order.teamKey),
            inline: true
          }
        )
        .setTimestamp();

      // Add payment method if provided
      if (paymentData.method) {
        embed.addFields({
          name: '💳 Payment Method',
          value: paymentData.method.toUpperCase(),
          inline: true
        });
      }

      // Add reference ID if provided
      if (paymentData.referenceId) {
        embed.addFields({
          name: '📋 Reference ID',
          value: paymentData.referenceId,
          inline: true
        });
      }

      embed.setFooter({ 
        text: 'Auto-fulfilled — Team role assigned and prize pool updated' 
      });

      if (config.isTestMode()) {
        embed.setFooter({ 
          text: 'Auto-fulfilled — Team role assigned and prize pool updated (TEST MODE)' 
        });
      }

      // Post receipt with commissioner mention
      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `<@&${commissionerRoleId}>` : null;

      const message = await receiptChannel.send({
        content: content,
        embeds: [embed]
      });

      if (this.TEST_MODE) {
        console.log(`[TEST] Posted team claim receipt to #receipts for order ${order.id}`);
      }

      return {
        posted: true,
        messageId: message.id,
        channelId: receiptChannelId,
        embed: embed.toJSON()
      };

    } catch (error) {
      console.error('Error generating team claim receipt:', error);
      return {
        posted: false,
        error: error.message
      };
    }
  }

  /**
   * Notify user of fulfillment status
   * @param {Object} guild - Discord guild
   * @param {Object} order - Order
   * @param {Object} result - Fulfillment result
   */
  async notifyUserFulfillment(guild, order, result) {
    try {
      const client = guild.client;
      const user = await client.users.fetch(order.userId);

      let embed;
      
      if (result.success) {
        const teamLogo = teamUtils.getTeamLogo(order.teamKey);
        const teamColor = teamUtils.getTeamColor(order.teamKey);

        embed = new EmbedBuilder()
          .setTitle('🎉 Team Claim Completed!')
          .setDescription(`Your payment has been confirmed and **${order.teamName}** is now officially yours!`)
          .setColor(teamColor)
          .setThumbnail(teamLogo)
          .addFields([
            {
              name: '🏈 Team',
              value: `${order.teamName}`,
              inline: true
            },
            {
              name: '🏷️ Tier',
              value: order.tier,
              inline: true
            },
            {
              name: '💰 Amount Paid',
              value: `$${order.amount}`,
              inline: true
            },
            {
              name: '👑 Role Assigned',
              value: teamService.generateRoleName(order.teamKey),
              inline: true
            },
            {
              name: '✅ Status',
              value: 'Your team role has been assigned and you can now participate in all league activities.',
              inline: false
            }
          ])
          .setTimestamp();

        if (result.receiptPosted) {
          embed.addFields({
            name: '📄 Receipt',
            value: 'A receipt has been posted in the receipts channel for league records.',
            inline: false
          });
        }

      } else {
        embed = new EmbedBuilder()
          .setTitle('❌ Team Claim Fulfillment Failed')
          .setDescription(`There was an issue completing your team claim. Please contact a commissioner.`)
          .setColor(0xff0000)
          .addFields([
            {
              name: '🏈 Team',
              value: order.teamName,
              inline: true
            },
            {
              name: '💰 Amount',
              value: `$${order.amount}`,
              inline: true
            },
            {
              name: '❌ Error',
              value: result.error || 'Unknown error occurred',
              inline: false
            },
            {
              name: '🔧 Next Steps',
              value: 'A commissioner has been notified and will resolve this issue manually. Your payment is secure.',
              inline: false
            }
          ])
          .setTimestamp();
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      // Try to send DM
      try {
        await user.send({ embeds: [embed] });
        
        if (this.TEST_MODE) {
          console.log(`[TEST] Sent fulfillment notification DM to user ${order.userId}`);
        }
      } catch (dmError) {
        console.log(`Could not send DM to user ${order.userId}, user has DMs disabled or bot blocked`);
        
        // Fallback: Try to notify in a public channel if available
        try {
          const generalChannelId = config.getChannel('LG_CHAT_CHANNEL_ID');
          
          if (generalChannelId) {
            const generalChannel = guild.channels.cache.get(generalChannelId);
            if (generalChannel) {
              const publicEmbed = embed.setDescription(
                `<@${order.userId}> - ${embed.data.description}`
              );
              
              await generalChannel.send({ embeds: [publicEmbed] });
              
              if (this.TEST_MODE) {
                console.log(`[TEST] Sent fulfillment notification to public channel for user ${order.userId}`);
              }
            }
          }
        } catch (channelError) {
          console.error('Failed to send notification to public channel:', channelError);
        }
      }

    } catch (error) {
      console.error('Error notifying user of fulfillment:', error);
    }
  }

  /**
   * Process all verified pending orders for fulfillment
   * @param {Object} guild - Discord guild
   * @returns {Array} Fulfillment results
   */
  async processVerifiedOrders(guild) {
    try {
      const verifiedOrders = await this.pendingOrderService.getOrdersByStatus(PENDING_ORDER_STATUS.VERIFIED);
      const results = [];

      for (const order of verifiedOrders) {
        if (order.type === 'team_claim') {
          const result = await this.fulfillTeamClaim(order.id, guild);
          results.push(result);
        }
      }

      if (this.TEST_MODE && results.length > 0) {
        console.log(`[TEST] Processed ${results.length} verified team claim orders`);
      }

      return results;
    } catch (error) {
      console.error('Error processing verified orders:', error);
      return [];
    }
  }

  /**
   * Get fulfillment statistics
   * @returns {Object} Statistics about team claim fulfillments
   */
  async getTeamClaimStats() {
    const orderStats = await this.pendingOrderService.getStats();
    
    return {
      pendingTeamClaims: orderStats.byType.team_claim || 0,
      totalTeamClaimValue: orderStats.totalValue || 0,
      ...orderStats
    };
  }
}

module.exports = {
  TeamFulfillmentService
};