const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { UnifiedPaymentService, ORDER_STATUS } = require('./unified-payment-service');
const { teamUtils } = require('../../data/teams');
const config = require('../../config');

/**
 * Discord Payment Dashboard - Real-time payment management through Discord channels
 * Staff Channel: #payment-status (1415012438134231060) - Full details with action buttons
 * Public Channel: #pending-transactions - Privacy-conscious status updates
 */

const PAYMENT_CHANNELS = {
  STAFF: '1415012438134231060',    // Staff channel ID provided
  PUBLIC: null                     // Will be set when public channel is created
};

class DiscordPaymentDashboard {
  constructor(client) {
    this.client = client;
    this.paymentService = new UnifiedPaymentService();
    
    // Track message IDs for updates
    this.orderMessages = new Map(); // orderId -> { staffMessageId, publicMessageId }
    
    // Setup event listeners
    this.setupEventListeners();
    
    // Daily summary message ID (pinned in staff channel)
    this.dailySummaryMessageId = null;
  }

  /**
   * Initialize the dashboard by setting up event listeners
   */
  setupEventListeners() {
    // Listen for payment service events
    this.paymentService.onEvent('orderCreated', this.handleOrderCreated.bind(this));
    this.paymentService.onEvent('orderStatusUpdated', this.handleOrderStatusUpdated.bind(this));
  }

  /**
   * Set public channel ID
   */
  setPublicChannelId(channelId) {
    PAYMENT_CHANNELS.PUBLIC = channelId;
  }

  /**
   * Handle new order creation
   */
  async handleOrderCreated(order) {
    try {
      // Skip dashboard notifications for pay command orders to avoid duplicate embeds
      if (order.metadata?.source === 'pay-command') {
        console.log(`[DASHBOARD] Skipping notification for pay command order: ${order.id}`);
        return;
      }

      // Post to staff channel with full details
      const staffMessageId = await this.postToStaffChannel(order);

      // Post to public channel if configured
      let publicMessageId = null;
      if (PAYMENT_CHANNELS.PUBLIC) {
        publicMessageId = await this.postToPublicChannel(order);
      }

      // Track message IDs for updates
      this.orderMessages.set(order.id, {
        staffMessageId,
        publicMessageId
      });
      
      // Update daily summary
      await this.updateDailySummary();
      
    } catch (error) {
      console.error('[DASHBOARD] Error handling order creation:', error);
    }
  }

  /**
   * Handle order status updates
   */
  async handleOrderStatusUpdated(order) {
    try {
      const messageIds = this.orderMessages.get(order.id);
      
      if (messageIds) {
        // Update staff channel message
        if (messageIds.staffMessageId) {
          await this.updateStaffMessage(order, messageIds.staffMessageId);
        }
        
        // Update public channel message
        if (messageIds.publicMessageId && PAYMENT_CHANNELS.PUBLIC) {
          await this.updatePublicMessage(order, messageIds.publicMessageId);
        }
      }
      
      // Update daily summary
      await this.updateDailySummary();
      
    } catch (error) {
      console.error('[DASHBOARD] Error handling status update:', error);
    }
  }

  /**
   * Post order to staff channel with full details and action buttons
   */
  async postToStaffChannel(order) {
    try {
      const guild = this.client.guilds.cache.first();
      const channel = guild?.channels.cache.get(PAYMENT_CHANNELS.STAFF);
      
      if (!channel) {
        console.error('[DASHBOARD] Staff channel not found:', PAYMENT_CHANNELS.STAFF);
        return null;
      }

      const embed = this.createStaffEmbed(order);
      const buttons = this.createStaffButtons(order);
      
      const message = await channel.send({
        embeds: [embed],
        components: buttons.length > 0 ? [buttons] : []
      });

      return message.id;
      
    } catch (error) {
      console.error('[DASHBOARD] Error posting to staff channel:', error);
      return null;
    }
  }

  /**
   * Post order to public channel with privacy-conscious details
   */
  async postToPublicChannel(order) {
    try {
      const guild = this.client.guilds.cache.first();
      const channel = guild?.channels.cache.get(PAYMENT_CHANNELS.PUBLIC);
      
      if (!channel) {
        return null; // Public channel not configured
      }

      const embed = this.createPublicEmbed(order);
      
      const message = await channel.send({
        embeds: [embed]
      });

      return message.id;
      
    } catch (error) {
      console.error('[DASHBOARD] Error posting to public channel:', error);
      return null;
    }
  }

  /**
   * Update existing staff channel message
   */
  async updateStaffMessage(order, messageId) {
    try {
      const guild = this.client.guilds.cache.first();
      const channel = guild?.channels.cache.get(PAYMENT_CHANNELS.STAFF);
      
      if (!channel) return;
      
      const message = await channel.messages.fetch(messageId);
      const embed = this.createStaffEmbed(order);
      const buttons = this.createStaffButtons(order);
      
      await message.edit({
        embeds: [embed],
        components: buttons.length > 0 ? [buttons] : []
      });
      
    } catch (error) {
      console.error('[DASHBOARD] Error updating staff message:', error);
    }
  }

  /**
   * Update existing public channel message
   */
  async updatePublicMessage(order, messageId) {
    try {
      const guild = this.client.guilds.cache.first();
      const channel = guild?.channels.cache.get(PAYMENT_CHANNELS.PUBLIC);
      
      if (!channel) return;
      
      const message = await channel.messages.fetch(messageId);
      const embed = this.createPublicEmbed(order);
      
      await message.edit({
        embeds: [embed]
      });
      
    } catch (error) {
      console.error('[DASHBOARD] Error updating public message:', error);
    }
  }

  /**
   * Create staff embed with full order details
   */
  createStaffEmbed(order) {
    const statusColors = {
      [ORDER_STATUS.PENDING]: 0xffaa00,     // Orange
      [ORDER_STATUS.PAID]: 0x00aaff,        // Blue
      [ORDER_STATUS.FULFILLED]: 0x00ff00    // Green
    };

    const statusEmojis = {
      [ORDER_STATUS.PENDING]: '⏳',
      [ORDER_STATUS.PAID]: '💳',
      [ORDER_STATUS.FULFILLED]: '✅'
    };

    const embed = new EmbedBuilder()
      .setTitle(`${statusEmojis[order.status]} ${order.status.toUpperCase()} PAYMENT`)
      .setColor(statusColors[order.status] || 0x666666)
      .addFields(
        { name: 'Order ID', value: `\`${order.id}\``, inline: true },
        { name: 'User', value: `<@${order.userId}>`, inline: true },
        { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true }
      );

    // Add team info if available
    if (order.teamId) {
      embed.addFields({ name: 'Team', value: order.teamId, inline: true });
      
      // Add team logo
      const teamLogo = teamUtils.getTeamLogo(order.teamId);
      if (teamLogo) {
        embed.setThumbnail(teamLogo);
      }
    }

    // Add item details
    embed.addFields(
      { name: 'Type', value: order.type.replace('_', ' ').toUpperCase(), inline: true },
      { name: 'Item', value: order.itemLabel || order.itemKey, inline: true },
      { name: 'Method', value: order.method.toUpperCase(), inline: true }
    );

    // Add player name if applicable
    if (order.playerName) {
      embed.addFields({ name: 'Player', value: order.playerName, inline: true });
    }

    // Add payment code for manual methods
    if (order.method !== 'paypal') {
      embed.addFields({ name: 'Payment Code', value: `\`${order.paymentCode}\``, inline: true });
    }

    // Add verification info if verified
    if (order.paymentVerified) {
      const verificationInfo = [
        `✅ Verified by: ${order.paymentVerifiedBy}`,
        `🕐 Verified at: <t:${Math.floor(new Date(order.paymentVerifiedAt).getTime() / 1000)}:R>`
      ];
      
      if (order.metadata?.verificationMethod) {
        verificationInfo.push(`🔍 Method: ${order.metadata.verificationMethod}`);
      }
      
      embed.addFields({
        name: 'Verification Status',
        value: verificationInfo.join('\n'),
        inline: false
      });
    }

    // Add timestamps
    embed.addFields({
      name: 'Timeline',
      value: [
        `📅 Created: <t:${Math.floor(new Date(order.createdAt).getTime() / 1000)}:R>`,
        `⏰ Expires: <t:${Math.floor(new Date(order.expiresAt).getTime() / 1000)}:R>`
      ].join('\n'),
      inline: false
    });

    embed.setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: 'TEST MODE - Staff Payment Dashboard' });
    }

    return embed;
  }

  /**
   * Create public embed with privacy-conscious details
   */
  createPublicEmbed(order) {
    const statusColors = {
      [ORDER_STATUS.PENDING]: 0xffaa00,
      [ORDER_STATUS.PAID]: 0x00aaff,
      [ORDER_STATUS.FULFILLED]: 0x00ff00
    };

    const statusEmojis = {
      [ORDER_STATUS.PENDING]: '⏳',
      [ORDER_STATUS.PAID]: '💳',
      [ORDER_STATUS.FULFILLED]: '✅'
    };

    const publicStatus = this.getPublicStatusText(order.status);

    const embed = new EmbedBuilder()
      .setTitle(`${statusEmojis[order.status]} ${publicStatus}`)
      .setColor(statusColors[order.status] || 0x666666)
      .addFields(
        { name: 'Order', value: `\`${order.id}\``, inline: true },
        { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true },
        { name: 'Type', value: order.type.replace('_', ' ').toUpperCase(), inline: true }
      );

    // Add team info (no user info for privacy)
    if (order.teamId) {
      embed.addFields({ name: 'Team', value: order.teamId, inline: true });
    }

    // Add processing time estimate for pending orders
    if (order.status === ORDER_STATUS.PENDING) {
      const processingEstimate = order.method === 'paypal' ? 
        'Usually instant' : 
        'Manual review (5-30 mins)';
      
      embed.addFields({ 
        name: 'Est. Processing', 
        value: processingEstimate, 
        inline: true 
      });
    }

    embed.setTimestamp();
    embed.setFooter({ text: 'Questions? Contact @Staff' });

    return embed;
  }

  /**
   * Create action buttons for staff
   */
  createStaffButtons(order) {
    const buttons = new ActionRowBuilder();

    if (order.status === ORDER_STATUS.PENDING) {
      // For pending orders - verify/reject options
      buttons.addComponents(
        new ButtonBuilder()
          .setCustomId(`verify_payment_${order.id}`)
          .setLabel('✅ Verify & Fulfill')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`reject_payment_${order.id}`)
          .setLabel('❌ Reject')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`extend_expiry_${order.id}`)
          .setLabel('⏰ Extend Time')
          .setStyle(ButtonStyle.Secondary)
      );
      
      // Add message user button
      buttons.addComponents(
        new ButtonBuilder()
          .setCustomId(`message_user_${order.id}`)
          .setLabel('💬 Message User')
          .setStyle(ButtonStyle.Primary)
      );

    } else if (order.status === ORDER_STATUS.PAID) {
      // For paid orders - fulfill option
      buttons.addComponents(
        new ButtonBuilder()
          .setCustomId(`fulfill_order_${order.id}`)
          .setLabel('🚀 Fulfill Order')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`view_details_${order.id}`)
          .setLabel('👁️ View Details')
          .setStyle(ButtonStyle.Secondary)
      );

    } else if (order.status === ORDER_STATUS.FULFILLED) {
      // For fulfilled orders - view only
      buttons.addComponents(
        new ButtonBuilder()
          .setCustomId(`view_details_${order.id}`)
          .setLabel('👁️ View Details')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`refund_order_${order.id}`)
          .setLabel('🔄 Refund')
          .setStyle(ButtonStyle.Danger)
      );
    }

    return buttons;
  }

  /**
   * Update daily summary (pinned message in staff channel)
   */
  async updateDailySummary() {
    try {
      const guild = this.client.guilds.cache.first();
      const channel = guild?.channels.cache.get(PAYMENT_CHANNELS.STAFF);
      
      if (!channel) return;

      const stats = await this.paymentService.getOrderStats('24h');
      const embed = await this.createDailySummaryEmbed(stats);

      if (this.dailySummaryMessageId) {
        // Update existing summary
        try {
          const message = await channel.messages.fetch(this.dailySummaryMessageId);
          await message.edit({ embeds: [embed] });
        } catch {
          // Message not found, create new one
          const newMessage = await channel.send({ embeds: [embed] });
          this.dailySummaryMessageId = newMessage.id;
          await newMessage.pin();
        }
      } else {
        // Create new summary
        const message = await channel.send({ embeds: [embed] });
        this.dailySummaryMessageId = message.id;
        await message.pin();
      }

    } catch (error) {
      console.error('[DASHBOARD] Error updating daily summary:', error);
    }
  }

  /**
   * Create daily summary embed
   */
  async createDailySummaryEmbed(stats) {
    const today = new Date().toLocaleDateString('en-US', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });

    const embed = new EmbedBuilder()
      .setTitle('📊 DAILY PAYMENT SUMMARY')
      .setDescription(`**${today}**`)
      .setColor(0x00ff88)
      .addFields(
        { 
          name: '💰 Revenue', 
          value: `$${stats.totalValue.toFixed(2)}`, 
          inline: true 
        },
        { 
          name: '📦 Orders', 
          value: `${stats.total}`, 
          inline: true 
        },
        { 
          name: '🤖 Auto Rate', 
          value: `${stats.autoVerificationRate.toFixed(1)}%`, 
          inline: true 
        }
      );

    // Status breakdown
    const statusText = [
      `✅ Fulfilled: ${stats.byStatus.fulfilled || 0}`,
      `💳 Paid: ${stats.byStatus.paid || 0}`,
      `⏳ Pending: ${stats.byStatus.pending || 0}`
    ].join('\n');

    embed.addFields({ name: 'Status Breakdown', value: statusText, inline: true });

    // Method breakdown
    const methodText = [
      `💳 PayPal: ${stats.byMethod.paypal || 0}`,
      `📱 Zelle: ${stats.byMethod.zelle || 0}`,
      `💵 CashApp: ${stats.byMethod.cashapp || 0}`,
      `🏦 Chime: ${stats.byMethod.chime || 0}`
    ].join('\n');

    embed.addFields({ name: 'Payment Methods', value: methodText, inline: true });

    // Type breakdown  
    const typeText = [
      `🏪 Shop: ${stats.byType.shop || 0}`,
      `🏈 Teams: ${stats.byType.team_claim || 0}`,
      `💰 Bids: ${stats.byType.bid || 0}`
    ].join('\n');

    embed.addFields({ name: 'Order Types', value: typeText, inline: true });

    // Performance metrics
    const performanceText = [
      `⏱️ Avg Processing: ${stats.avgProcessingTime.toFixed(1)} mins`,
      `🤖 Auto-Verification: ${stats.autoVerificationRate.toFixed(1)}%`,
      `📈 Success Rate: ${((stats.byStatus.fulfilled || 0) / Math.max(stats.total, 1) * 100).toFixed(1)}%`
    ].join('\n');

    embed.addFields({ 
      name: 'Performance', 
      value: performanceText, 
      inline: false 
    });

    embed.setTimestamp();
    embed.setFooter({ text: '🔄 Updates every transaction' });

    return embed;
  }

  /**
   * Handle staff button interactions
   */
  async handleButtonInteraction(interaction) {
    if (!interaction.customId.includes('_payment_') && 
        !interaction.customId.includes('_order_') &&
        !interaction.customId.includes('_expiry_') &&
        !interaction.customId.includes('_user_')) {
      return;
    }

    const parts = interaction.customId.split('_');
    const action = parts[0];
    const orderId = parts[parts.length - 1];

    try {
      // UnifiedButtonRouter already deferred the interaction, so don't defer again
      if (!interaction.replied && !interaction.deferred) {
        await interaction.deferReply({ ephemeral: true });
      }

      const order = await this.paymentService.getOrder(orderId);
      if (!order) {
        await interaction.editReply('❌ Order not found.');
        return;
      }

      switch (action) {
        case 'verify':
        case 'approve':
          await this.handleVerifyPayment(interaction, order);
          break;
        case 'reject':
          await this.handleRejectPayment(interaction, order);
          break;
        case 'fulfill':
          await this.handleFulfillOrder(interaction, order);
          break;
        case 'extend':
          await this.handleExtendExpiry(interaction, order);
          break;
        case 'message':
          await this.handleMessageUser(interaction, order);
          break;
        case 'view':
          await this.handleViewDetails(interaction, order);
          break;
        case 'refund':
          await this.handleRefundOrder(interaction, order);
          break;
        default:
          await interaction.editReply('❌ Unknown action.');
      }

    } catch (error) {
      console.error('[DASHBOARD] Button interaction error:', error);
      await interaction.editReply('❌ An error occurred processing this action.');
    }
  }

  /**
   * Handle verify payment button
   */
  async handleVerifyPayment(interaction, order) {
    // Use UnifiedPaymentIntegration for proper bid fulfillment
    const { UnifiedPaymentIntegration } = require('../unified-payment-integration');
    const integration = new UnifiedPaymentIntegration(this.client);

    const result = await integration.verifyOrder(
      order.id,
      interaction.user.id,
      { verificationMethod: 'manual_staff_approval' }
    );

    if (result.success) {
      await interaction.editReply(`✅ Order ${order.id} has been verified and fulfilled! ${result.message || ''}`);
    } else {
      await interaction.editReply(`❌ Failed to verify order: ${result.error}`);
    }
  }

  /**
   * Handle reject payment button
   */
  async handleRejectPayment(interaction, order) {
    // For now, just update status - could add rejection reason modal later
    await this.paymentService.updateOrderStatus(
      order.id, 
      'rejected', 
      { 
        rejectedBy: interaction.user.id,
        rejectedAt: new Date().toISOString(),
        rejectionReason: 'Staff rejected payment'
      }, 
      interaction.user.id
    );

    await interaction.editReply(`❌ Order ${order.id} has been rejected.`);
  }

  /**
   * Handle fulfill order button
   */
  async handleFulfillOrder(interaction, order) {
    const updatedOrder = await this.paymentService.fulfillOrder(
      order.id,
      interaction.user.id,
      { fulfillmentMethod: 'manual_staff_action' }
    );

    await interaction.editReply(`🚀 Order ${order.id} has been fulfilled!`);
  }

  /**
   * Handle extend expiry button
   */
  async handleExtendExpiry(interaction, order) {
    const newExpiryTime = new Date(Date.now() + 24 * 60 * 60 * 1000); // Extend 24 hours
    
    await this.paymentService.updateOrderStatus(
      order.id,
      order.status,
      { 
        expiresAt: newExpiryTime.toISOString(),
        extendedBy: interaction.user.id,
        extendedAt: new Date().toISOString()
      },
      interaction.user.id
    );

    await interaction.editReply(`⏰ Order ${order.id} expiry extended to <t:${Math.floor(newExpiryTime.getTime() / 1000)}:f>`);
  }

  /**
   * Handle message user button
   */
  async handleMessageUser(interaction, order) {
    await interaction.editReply(`💬 Order ${order.id} - User: <@${order.userId}>\n\nUse Discord DM to contact the user about their payment.`);
  }

  /**
   * Handle view details button
   */
  async handleViewDetails(interaction, order) {
    const embed = this.paymentService.createOrderEmbed(order);
    await interaction.editReply({ embeds: [embed] });
  }

  /**
   * Handle refund order button
   */
  async handleRefundOrder(interaction, order) {
    await interaction.editReply(`🔄 Refund process for order ${order.id} would be handled here.\n\nContact user: <@${order.userId}> to arrange refund.`);
  }

  /**
   * Get user-friendly status text for public display
   */
  getPublicStatusText(status) {
    switch (status) {
      case ORDER_STATUS.PENDING: return 'PENDING PAYMENT';
      case ORDER_STATUS.PAID: return 'PROCESSING ORDER';  
      case ORDER_STATUS.FULFILLED: return 'COMPLETED';
      default: return status.toUpperCase();
    }
  }
}

module.exports = {
  DiscordPaymentDashboard,
  PAYMENT_CHANNELS
};