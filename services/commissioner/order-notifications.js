/**
 * Commissioner Order Notification System
 * Handles automatic notifications to commissioners when orders are created or updated
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../../config');

class OrderNotificationService {
  constructor(client) {
    this.client = client;
    this.newOrdersChannelId = process.env.NEW_ORDERS_CHANNEL_ID;
    this.paymentReviewChannelId = process.env.PAYMENT_REVIEW_CHANNEL_ID;
    this.orderHistoryChannelId = process.env.ORDER_HISTORY_CHANNEL_ID;
    this.commissionerRoleId = process.env.COMMISSIONER_ROLE_ID;
  }

  /**
   * Notify commissioners about new order submission
   * @param {Object} order - Order details
   * @param {Object} user - Discord user who submitted the order
   */
  async notifyNewOrder(order, user) {
    try {
      const channel = await this.client.channels.fetch(this.newOrdersChannelId);
      if (!channel) {
        console.error('New orders channel not found:', this.newOrdersChannelId);
        return;
      }

      const embed = this.createNewOrderEmbed(order, user);
      const buttons = this.createOrderActionButtons(order.id);

      const message = await channel.send({
        content: `🔔 <@&${this.commissionerRoleId}> New payment submission!`,
        embeds: [embed],
        components: [buttons]
      });

      console.log(`✅ New order notification sent for ${order.id}`);
      return message;
    } catch (error) {
      console.error('Error sending new order notification:', error);
    }
  }

  /**
   * Create embed for new order notifications
   * @param {Object} order - Order details
   * @param {Object} user - Discord user
   * @returns {EmbedBuilder} New order embed
   */
  createNewOrderEmbed(order, user) {
    const { teamUtils } = require('../../data/teams');
    const teamColor = teamUtils.getTeamColor(order.teamId) || 0xffa500;

    const embed = new EmbedBuilder()
      .setTitle('💳 New Payment Submission')
      .setDescription(`${user.displayName || user.username} submitted payment proof`)
      .setColor(teamColor)
      .setThumbnail(user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
        { name: '💰 Amount', value: `$${order.amount}`, inline: true },
        { name: '💳 Method', value: order.method, inline: true },
        { name: '🏈 Team', value: order.teamId, inline: true },
        { name: '📦 Item', value: order.itemLabel, inline: true },
        { name: '⏰ Status', value: order.status.toUpperCase(), inline: true }
      );

    if (order.playerName) {
      embed.addFields({ name: '👤 Player', value: order.playerName, inline: true });
    }

    if (order.quantity && order.quantity > 1) {
      embed.addFields({ name: '🔢 Quantity', value: `${order.quantity}`, inline: true });
    }

    // Add special handling for buy-all packages
    if (order.itemKey === 'BUY_ALL_PACKAGE' && order.metadata?.items) {
      const itemsList = order.metadata.items.map(item => 
        `• ${item.label} x${item.quantity}`
      ).join('\n');
      
      embed.addFields({
        name: '📦 Package Contents',
        value: itemsList,
        inline: false
      });

      if (order.metadata.originalPrice && order.metadata.savings) {
        embed.addFields(
          { name: '💸 Original Price', value: `$${order.metadata.originalPrice}`, inline: true },
          { name: '💚 Savings', value: `$${order.metadata.savings}`, inline: true }
        );
      }
    }

    embed.addFields({
      name: '👀 Next Steps',
      value: [
        '1. Review payment screenshot/proof',
        '2. Verify amount and memo code match',
        '3. Click "Approve" or "Reject" below',
        '4. Implement in-game if approved'
      ].join('\n'),
      inline: false
    });

    embed.setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) Commissioner Review Required' });
    } else {
      embed.setFooter({ text: 'Commissioner Action Required • Click buttons below' });
    }

    return embed;
  }

  /**
   * Create action buttons for order management
   * @param {string} orderId - Order ID
   * @returns {ActionRowBuilder} Button row
   */
  createOrderActionButtons(orderId) {
    return new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`approve_payment_${orderId}`)
          .setLabel('✅ Approve Payment')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`reject_payment_${orderId}`)
          .setLabel('❌ Reject Payment')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`view_order_details_${orderId}`)
          .setLabel('📋 View Details')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`request_more_info_${orderId}`)
          .setLabel('❓ Request More Info')
          .setStyle(ButtonStyle.Primary)
      );
  }

  /**
   * Log order status change to order history channel
   * @param {Object} order - Order details
   * @param {string} action - Action taken (approved, rejected, fulfilled, etc.)
   * @param {Object} commissioner - Commissioner who took action
   * @param {string} notes - Optional notes
   */
  async logOrderHistory(order, action, commissioner, notes = null) {
    try {
      const channel = await this.client.channels.fetch(this.orderHistoryChannelId);
      if (!channel) {
        console.error('Order history channel not found:', this.orderHistoryChannelId);
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle(`📊 Order ${action.toUpperCase()}`)
        .setColor(this.getActionColor(action))
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '🏈 Team', value: order.teamId, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '💰 Amount', value: `$${order.amount}`, inline: true },
          { name: '👨‍💼 Commissioner', value: commissioner.displayName || commissioner.username, inline: true },
          { name: '📅 Action Time', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true }
        );

      if (notes) {
        embed.addFields({ name: '📝 Notes', value: notes, inline: false });
      }

      embed.setTimestamp();
      embed.setFooter({ text: `Order History Log • ${action}` });

      await channel.send({ embeds: [embed] });
      console.log(`✅ Order history logged: ${order.id} - ${action}`);
    } catch (error) {
      console.error('Error logging order history:', error);
    }
  }

  /**
   * Get color for different actions
   * @param {string} action - Action type
   * @returns {number} Color hex
   */
  getActionColor(action) {
    const colors = {
      'approved': 0x00ff00,
      'rejected': 0xff0000,
      'fulfilled': 0x0066ff,
      'pending': 0xffa500,
      'disputed': 0xff6600,
      'cancelled': 0x666666
    };
    return colors[action.toLowerCase()] || 0x666666;
  }

  /**
   * Send notification when order is approved and ready for fulfillment
   * @param {Object} order - Order details
   * @param {Object} commissioner - Commissioner who approved
   */
  async notifyReadyForFulfillment(order, commissioner) {
    try {
      const channel = await this.client.channels.fetch(this.paymentReviewChannelId);
      if (!channel) return;

      const embed = new EmbedBuilder()
        .setTitle('✅ Payment Approved - Ready for Implementation')
        .setColor(0x00ff00)
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '🏈 Team', value: order.teamId, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '👨‍💼 Approved By', value: commissioner.displayName || commissioner.username, inline: true }
        );

      if (order.playerName) {
        embed.addFields({ name: '👤 Player', value: order.playerName, inline: true });
      }

      embed.addFields({
        name: '🎮 Next Steps',
        value: [
          '1. Implement upgrade in Madden',
          '2. Click "Mark as Fulfilled" when complete',
          '3. Player will be notified automatically'
        ].join('\n'),
        inline: false
      });

      const buttons = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`mark_fulfilled_${order.id}`)
            .setLabel('🎉 Mark as Fulfilled')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`view_order_details_${order.id}`)
            .setLabel('📋 View Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await channel.send({ embeds: [embed], components: [buttons] });
    } catch (error) {
      console.error('Error sending fulfillment notification:', error);
    }
  }
}

module.exports = { OrderNotificationService };