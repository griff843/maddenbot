const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { loadData, saveData } = require('./storage');
const { teamUtils } = require('../data/teams');
const config = require('../config');

/**
 * Pending Order Management Service
 * Handles team claims and other purchases that need payment confirmation
 * before receipts are generated and fulfillment occurs
 */

const PENDING_ORDER_STATUS = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',    // Order created, waiting for payment
  PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',  // Payment claimed by user, needs verification
  VERIFIED: 'VERIFIED',                  // Payment verified by staff
  FULFILLED: 'FULFILLED',                // Order completed and receipt generated
  CANCELED: 'CANCELED',                  // Order canceled
  EXPIRED: 'EXPIRED'                     // Order expired due to timeout
};

const PENDING_ORDER_TYPES = {
  TEAM_CLAIM: 'team_claim',
  DEV_SHOP: 'dev_shop',
  OTHER: 'other'
};

class PendingOrderService {
  constructor() {
    this.ordersFile = path.join(__dirname, '..', 'storage', 'pending-orders.json');
    this.auditFile = path.join(__dirname, '..', 'storage', 'pending-orders-audit.json');
    this.TEST_MODE = process.env.TEST_MODE === 'true';
  }

  /**
   * Ensure storage files exist
   */
  async ensureStorageExists() {
    try {
      await fs.access(this.ordersFile);
    } catch {
      await fs.writeFile(this.ordersFile, JSON.stringify([]));
    }

    try {
      await fs.access(this.auditFile);
    } catch {
      await fs.writeFile(this.auditFile, JSON.stringify([]));
    }
  }

  /**
   * Create a pending order for team claim
   * @param {Object} orderData - Order information
   * @returns {Object} Created order
   */
  async createTeamClaimOrder(orderData) {
    await this.ensureStorageExists();
    
    const order = {
      id: uuidv4(),
      type: PENDING_ORDER_TYPES.TEAM_CLAIM,
      status: PENDING_ORDER_STATUS.PENDING_PAYMENT,
      userId: orderData.userId,
      teamKey: orderData.teamKey,
      teamName: orderData.teamName,
      tier: orderData.tier,
      amount: orderData.amount,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + (24 * 60 * 60 * 1000)).toISOString(), // 24 hour expiry
      metadata: {
        guildId: orderData.guildId,
        channelId: orderData.channelId,
        interactionId: orderData.interactionId
      }
    };

    // Load existing orders
    const orders = await this.getOrders();
    orders.push(order);
    
    // Save updated orders
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));
    
    // Create audit entry
    await this.createAuditEntry(order, 'PENDING_ORDER_CREATED', {
      orderType: order.type,
      userId: order.userId,
      teamKey: order.teamKey,
      amount: order.amount
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Created pending team claim order: ${order.id} for team ${order.teamKey}`);
    }

    return order;
  }

  /**
   * Get all pending orders
   * @returns {Array} List of pending orders
   */
  async getOrders() {
    try {
      const data = await fs.readFile(this.ordersFile, 'utf8');
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  /**
   * Get orders by status
   * @param {string} status - Order status to filter by
   * @returns {Array} Filtered orders
   */
  async getOrdersByStatus(status) {
    const orders = await this.getOrders();
    return orders.filter(order => order.status === status);
  }

  /**
   * Get user's pending orders
   * @param {string} userId - User ID
   * @returns {Array} User's pending orders
   */
  async getUserOrders(userId) {
    const orders = await this.getOrders();
    return orders.filter(order => order.userId === userId);
  }

  /**
   * Get pending order by ID
   * @param {string} orderId - Order ID
   * @returns {Object|null} Order or null if not found
   */
  async getOrderById(orderId) {
    const orders = await this.getOrders();
    return orders.find(order => order.id === orderId) || null;
  }

  /**
   * Update order status
   * @param {string} orderId - Order ID
   * @param {string} status - New status
   * @param {Object} updateData - Additional data to update
   * @returns {boolean} Success status
   */
  async updateOrderStatus(orderId, status, updateData = {}) {
    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(order => order.id === orderId);
    
    if (orderIndex === -1) {
      return false;
    }

    const oldStatus = orders[orderIndex].status;
    orders[orderIndex].status = status;
    orders[orderIndex].updatedAt = new Date().toISOString();
    
    // Apply additional updates
    Object.assign(orders[orderIndex], updateData);
    
    // Save updated orders
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));
    
    // Create audit entry
    await this.createAuditEntry(orders[orderIndex], 'STATUS_UPDATED', {
      oldStatus: oldStatus,
      newStatus: status,
      updateData: updateData
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Updated order ${orderId} status: ${oldStatus} -> ${status}`);
    }

    return true;
  }

  /**
   * Cancel a pending order
   * @param {string} orderId - Order ID
   * @param {string} reason - Cancellation reason
   * @returns {boolean} Success status
   */
  async cancelOrder(orderId, reason = 'User canceled') {
    return await this.updateOrderStatus(orderId, PENDING_ORDER_STATUS.CANCELED, {
      canceledAt: new Date().toISOString(),
      cancelReason: reason
    });
  }

  /**
   * Mark order as expired
   * @param {string} orderId - Order ID
   * @returns {boolean} Success status
   */
  async expireOrder(orderId) {
    return await this.updateOrderStatus(orderId, PENDING_ORDER_STATUS.EXPIRED, {
      expiredAt: new Date().toISOString()
    });
  }

  /**
   * Process expired orders (cleanup task)
   * @returns {Array} List of expired order IDs
   */
  async processExpiredOrders() {
    const orders = await this.getOrders();
    const now = new Date();
    const expiredOrders = [];

    for (const order of orders) {
      if (order.status === PENDING_ORDER_STATUS.PENDING_PAYMENT && 
          new Date(order.expiresAt) < now) {
        await this.expireOrder(order.id);
        expiredOrders.push(order.id);
      }
    }

    if (this.TEST_MODE && expiredOrders.length > 0) {
      console.log(`[TEST] Expired ${expiredOrders.length} orders: ${expiredOrders.join(', ')}`);
    }

    return expiredOrders;
  }

  /**
   * Generate user confirmation embed for team claim
   * @param {Object} order - Pending order
   * @returns {Object} Discord embed
   */
  generateTeamClaimConfirmation(order) {
    const teamLogo = teamUtils.getTeamLogo(order.teamKey);
    const teamColor = teamUtils.getTeamColor(order.teamKey);

    const embed = new EmbedBuilder()
      .setTitle('🏈 Team Claim Pending')
      .setDescription(`Your claim for **${order.teamName}** has been submitted and is pending payment confirmation.`)
      .setColor(teamColor)
      .setThumbnail(teamLogo)
      .addFields(
        { name: 'Team', value: `${order.teamName}`, inline: true },
        { name: 'Tier', value: order.tier, inline: true },
        { name: 'Price', value: `$${order.amount}`, inline: true },
        { name: 'Status', value: '⏳ Pending Payment', inline: true },
        { name: 'Order ID', value: order.id.split('-')[0], inline: true },
        { name: 'Expires', value: `<t:${Math.floor(new Date(order.expiresAt).getTime() / 1000)}:R>`, inline: true }
      )
      .setFooter({ text: 'You will receive a receipt after payment is confirmed by staff.' })
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: 'You will receive a receipt after payment is confirmed by staff. (TEST MODE)' });
    }

    return embed;
  }

  /**
   * Generate pending notification embed for staff
   * @param {Object} order - Pending order
   * @returns {Object} Discord embed
   */
  generatePendingNotificationEmbed(order) {
    const teamLogo = teamUtils.getTeamLogo(order.teamKey);

    const embed = new EmbedBuilder()
      .setTitle('⏳ New Team Claim Pending Payment')
      .setColor(0xFFBF00) // Orange for pending
      .setThumbnail(teamLogo)
      .addFields(
        { name: '👤 User', value: `<@${order.userId}>`, inline: true },
        { name: '🏈 Team', value: `${order.teamName}`, inline: true },
        { name: '💰 Amount', value: `$${order.amount}`, inline: true },
        { name: '🏷️ Tier', value: order.tier, inline: true },
        { name: '📝 Order ID', value: order.id.split('-')[0], inline: true },
        { name: '⏰ Expires', value: `<t:${Math.floor(new Date(order.expiresAt).getTime() / 1000)}:R>`, inline: true }
      )
      .setFooter({ text: 'Receipt will be generated automatically when payment is confirmed.' })
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: 'Receipt will be generated automatically when payment is confirmed. (TEST MODE)' });
    }

    return embed;
  }

  /**
   * Post pending notification to staff channel
   * @param {Object} guild - Discord guild
   * @param {Object} order - Pending order
   * @returns {boolean} Success status
   */
  async postPendingNotification(guild, order) {
    try {
      const pendingChannelId = config.getChannel('PENDING_PAYMENTS_CHANNEL_ID');
      if (!pendingChannelId) {
        if (this.TEST_MODE) {
          console.log('[TEST] PENDING_PAYMENTS_CHANNEL_ID not configured');
        }
        return false;
      }

      const channel = guild.channels.cache.get(pendingChannelId);
      if (!channel) {
        if (this.TEST_MODE) {
          console.log(`[TEST] Pending payments channel not found: ${pendingChannelId}`);
        }
        return false;
      }

      const embed = this.generatePendingNotificationEmbed(order);
      
      // Create action buttons for staff
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`pending_verify_${order.id}`)
            .setLabel('Mark as Paid')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`pending_cancel_${order.id}`)
            .setLabel('Cancel Order')
            .setStyle(ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId(`pending_extend_${order.id}`)
            .setLabel('Extend Expiry')
            .setStyle(ButtonStyle.Secondary)
        );

      // Mention commissioner role if configured
      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `<@&${commissionerRoleId}> New team claim pending payment:` : 'New team claim pending payment:';

      await channel.send({
        content: content,
        embeds: [embed],
        components: [row]
      });

      if (this.TEST_MODE) {
        console.log(`[TEST] Posted pending notification for order ${order.id}`);
      }

      return true;
    } catch (error) {
      console.error('Error posting pending notification:', error);
      return false;
    }
  }

  /**
   * Create audit entry
   * @param {Object} order - Order
   * @param {string} action - Action performed
   * @param {Object} details - Additional details
   */
  async createAuditEntry(order, action, details) {
    try {
      const auditEntry = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        orderId: order.id,
        userId: order.userId,
        action: action,
        orderType: order.type,
        orderStatus: order.status,
        details: details
      };

      await this.ensureStorageExists();
      
      const auditLog = JSON.parse(await fs.readFile(this.auditFile, 'utf8'));
      auditLog.push(auditEntry);
      
      await fs.writeFile(this.auditFile, JSON.stringify(auditLog, null, 2));

      if (this.TEST_MODE) {
        console.log(`[TEST] Created audit entry: ${action} for order ${order.id}`);
      }

    } catch (error) {
      console.error('Error creating audit entry:', error);
    }
  }

  /**
   * Get pending order statistics
   * @returns {Object} Statistics
   */
  async getStats() {
    const orders = await this.getOrders();
    const stats = {
      total: orders.length,
      pending: 0,
      verified: 0,
      fulfilled: 0,
      canceled: 0,
      expired: 0,
      totalValue: 0,
      byType: {}
    };

    orders.forEach(order => {
      // Status counts
      switch (order.status) {
        case PENDING_ORDER_STATUS.PENDING_PAYMENT:
          stats.pending++;
          break;
        case PENDING_ORDER_STATUS.VERIFIED:
          stats.verified++;
          break;
        case PENDING_ORDER_STATUS.FULFILLED:
          stats.fulfilled++;
          break;
        case PENDING_ORDER_STATUS.CANCELED:
          stats.canceled++;
          break;
        case PENDING_ORDER_STATUS.EXPIRED:
          stats.expired++;
          break;
      }

      // Total value
      stats.totalValue += order.amount || 0;

      // By type
      if (!stats.byType[order.type]) {
        stats.byType[order.type] = 0;
      }
      stats.byType[order.type]++;
    });

    return stats;
  }
}

module.exports = {
  PendingOrderService,
  PENDING_ORDER_STATUS,
  PENDING_ORDER_TYPES
};