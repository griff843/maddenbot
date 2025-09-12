const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { EmbedBuilder } = require('discord.js');
const { loadData, saveData } = require('../storage');
const { teamUtils } = require('../../data/teams');
const config = require('../../config');

/**
 * Unified Payment Service - Single source of truth for all payment processing
 * Replaces fragmented legacy system with simplified 3-state workflow:
 * PENDING → PAID → FULFILLED
 */

// Unified Order Status - simplified from 12+ legacy statuses
const ORDER_STATUS = {
  PENDING: 'pending',      // Order created, awaiting payment
  PAID: 'paid',            // Payment received/verified
  FULFILLED: 'fulfilled'    // Order completed and delivered
};

// Order Types
const ORDER_TYPE = {
  SHOP: 'shop',
  TEAM_CLAIM: 'team_claim',
  BID: 'bid'
};

// Payment Methods
const PAYMENT_METHOD = {
  PAYPAL: 'paypal',
  ZELLE: 'zelle', 
  CASHAPP: 'cashapp',
  CHIME: 'chime'
};

class UnifiedPaymentService {
  constructor() {
    this.ordersFile = path.join(__dirname, '..', '..', 'storage', 'orders.json');
    this.auditFile = path.join(__dirname, '..', '..', 'storage', 'payment-audit.json');
    this.TEST_MODE = config.isTestMode();
    
    // Event handlers for real-time updates
    this.eventHandlers = new Map();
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
   * Generate unique order ID in format: ORDER-XXXX
   */
  generateOrderId() {
    const timestamp = Date.now().toString(36);
    const random = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `ORDER-${random}${timestamp.slice(-2).toUpperCase()}`;
  }

  /**
   * Generate payment code for manual verification
   */
  generatePaymentCode(orderId) {
    return orderId; // Use order ID as payment code for simplicity
  }

  /**
   * Create a new order
   */
  async createOrder({
    type,
    userId,
    teamId,
    itemKey,
    itemLabel,
    playerName = null,
    quantity = 1,
    amount,
    method,
    guildId,
    channelId,
    metadata = {}
  }) {
    await this.ensureStorageExists();

    const orderId = this.generateOrderId();
    const paymentCode = this.generatePaymentCode(orderId);
    const now = new Date().toISOString();
    
    const order = {
      id: orderId,
      type: type,
      status: ORDER_STATUS.PENDING,
      
      // User & Team Info
      userId: userId,
      teamId: teamId,
      
      // Item Details
      itemKey: itemKey,
      itemLabel: itemLabel,
      playerName: playerName,
      quantity: quantity,
      
      // Payment Info
      amount: parseFloat(amount),
      method: method,
      paymentCode: paymentCode,
      
      // Discord Context
      guildId: guildId,
      channelId: channelId,
      
      // Timestamps
      createdAt: now,
      updatedAt: now,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
      
      // Payment Tracking
      paymentVerified: false,
      paymentVerifiedAt: null,
      paymentVerifiedBy: null,
      externalTransactionId: null, // PayPal order ID, etc.
      
      // Fulfillment
      fulfilled: false,
      fulfilledAt: null,
      
      // Metadata
      metadata: {
        ...metadata,
        version: '2.0', // Unified system version
        source: 'unified-payment-service'
      }
    };

    // Save order
    const orders = await this.getOrders();
    orders.push(order);
    await this.saveOrders(orders);

    // Create audit entry
    await this.createAuditEntry(orderId, 'ORDER_CREATED', userId, {
      type: type,
      itemKey: itemKey,
      amount: amount,
      method: method
    });

    // Emit event for real-time updates
    await this.emitEvent('orderCreated', order);

    if (this.TEST_MODE) {
      console.log(`[UNIFIED] Created order: ${orderId} - ${itemLabel} ($${amount})`);
    }

    return order;
  }

  /**
   * Update order status with automatic audit logging
   */
  async updateOrderStatus(orderId, newStatus, updateData = {}, userId = 'system') {
    await this.ensureStorageExists();
    
    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(o => o.id === orderId);
    
    if (orderIndex === -1) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const order = orders[orderIndex];
    const oldStatus = order.status;
    
    // Update order
    order.status = newStatus;
    order.updatedAt = new Date().toISOString();
    
    // Apply additional updates
    Object.assign(order, updateData);
    
    // Status-specific updates
    if (newStatus === ORDER_STATUS.PAID && !order.paymentVerified) {
      order.paymentVerified = true;
      order.paymentVerifiedAt = new Date().toISOString();
      order.paymentVerifiedBy = userId;
    }
    
    if (newStatus === ORDER_STATUS.FULFILLED && !order.fulfilled) {
      order.fulfilled = true;
      order.fulfilledAt = new Date().toISOString();
    }

    orders[orderIndex] = order;
    await this.saveOrders(orders);

    // Create audit entry
    await this.createAuditEntry(orderId, 'STATUS_UPDATED', userId, {
      oldStatus: oldStatus,
      newStatus: newStatus,
      updateData: updateData
    });

    // Emit event for real-time updates
    await this.emitEvent('orderStatusUpdated', order);

    if (this.TEST_MODE) {
      console.log(`[UNIFIED] Order ${orderId} status: ${oldStatus} → ${newStatus}`);
    }

    return order;
  }

  /**
   * Verify payment (manual staff action)
   */
  async verifyPayment(orderId, staffUserId, verificationData = {}) {
    const updateData = {
      paymentVerified: true,
      paymentVerifiedAt: new Date().toISOString(),
      paymentVerifiedBy: staffUserId,
      ...verificationData
    };

    const order = await this.updateOrderStatus(orderId, ORDER_STATUS.PAID, updateData, staffUserId);
    
    // Auto-fulfill after verification unless specified otherwise
    if (verificationData.autoFulfill !== false) {
      return await this.fulfillOrder(orderId, staffUserId, { method: 'auto_after_verify' });
    }
    
    return order;
  }

  /**
   * Fulfill order (complete the transaction)
   */
  async fulfillOrder(orderId, staffUserId = 'system', fulfillmentData = {}) {
    const updateData = {
      fulfilled: true,
      fulfilledAt: new Date().toISOString(),
      fulfilledBy: staffUserId,
      ...fulfillmentData
    };

    return await this.updateOrderStatus(orderId, ORDER_STATUS.FULFILLED, updateData, staffUserId);
  }

  /**
   * Get order by ID
   */
  async getOrder(orderId) {
    const orders = await this.getOrders();
    return orders.find(o => o.id === orderId) || null;
  }

  /**
   * Get orders by user ID
   */
  async getUserOrders(userId) {
    const orders = await this.getOrders();
    return orders.filter(o => o.userId === userId);
  }

  /**
   * Get orders by status
   */
  async getOrdersByStatus(status) {
    const orders = await this.getOrders();
    return orders.filter(o => o.status === status);
  }

  /**
   * Get pending orders (require staff attention)
   */
  async getPendingOrders() {
    const orders = await this.getOrders();
    return orders.filter(o => 
      o.status === ORDER_STATUS.PENDING && 
      new Date(o.expiresAt) > new Date()
    );
  }

  /**
   * Get orders requiring manual verification
   */
  async getOrdersNeedingVerification() {
    const orders = await this.getOrders();
    return orders.filter(o => 
      o.status === ORDER_STATUS.PENDING && 
      o.method !== PAYMENT_METHOD.PAYPAL && // PayPal auto-verifies
      !o.paymentVerified
    );
  }

  /**
   * Expire old orders
   */
  async expireOldOrders() {
    const orders = await this.getOrders();
    const now = new Date();
    let expiredCount = 0;

    const updatedOrders = orders.map(order => {
      if (order.status === ORDER_STATUS.PENDING && new Date(order.expiresAt) < now) {
        order.status = 'expired';
        order.updatedAt = new Date().toISOString();
        order.expiredAt = new Date().toISOString();
        expiredCount++;
      }
      return order;
    });

    if (expiredCount > 0) {
      await this.saveOrders(updatedOrders);
      
      await this.createAuditEntry('BULK_EXPIRE', 'ORDERS_EXPIRED', 'system', {
        expiredCount: expiredCount
      });

      if (this.TEST_MODE) {
        console.log(`[UNIFIED] Expired ${expiredCount} orders`);
      }
    }

    return expiredCount;
  }

  /**
   * Search orders by payment code
   */
  async findOrderByPaymentCode(paymentCode) {
    const orders = await this.getOrders();
    return orders.find(o => o.paymentCode === paymentCode) || null;
  }

  /**
   * Auto-verify payment by code matching
   */
  async autoVerifyByPaymentCode(paymentCode, transactionData = {}) {
    const order = await this.findOrderByPaymentCode(paymentCode);
    
    if (!order) {
      return { success: false, error: 'Order not found' };
    }

    if (order.status !== ORDER_STATUS.PENDING) {
      return { success: false, error: 'Order not in pending status' };
    }

    // Verify amount if provided
    if (transactionData.amount && Math.abs(transactionData.amount - order.amount) > 0.01) {
      return { success: false, error: 'Amount mismatch' };
    }

    // Auto-verify and fulfill
    const verificationData = {
      autoVerified: true,
      verificationMethod: 'payment_code_match',
      transactionData: transactionData
    };

    await this.verifyPayment(order.id, 'auto_system', verificationData);
    
    if (this.TEST_MODE) {
      console.log(`[UNIFIED] Auto-verified order ${order.id} by payment code`);
    }

    return { success: true, order: order };
  }

  /**
   * Get order statistics
   */
  async getOrderStats(timeframe = '24h') {
    const orders = await this.getOrders();
    const now = new Date();
    let timeFilter;

    switch(timeframe) {
      case '1h': timeFilter = new Date(now.getTime() - 60 * 60 * 1000); break;
      case '24h': timeFilter = new Date(now.getTime() - 24 * 60 * 60 * 1000); break;
      case '7d': timeFilter = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
      default: timeFilter = new Date(0); // All time
    }

    const filteredOrders = orders.filter(o => new Date(o.createdAt) >= timeFilter);
    
    const stats = {
      total: filteredOrders.length,
      totalValue: filteredOrders.reduce((sum, o) => sum + o.amount, 0),
      byStatus: {},
      byMethod: {},
      byType: {},
      avgProcessingTime: 0,
      autoVerificationRate: 0
    };

    // Count by status
    Object.values(ORDER_STATUS).forEach(status => {
      stats.byStatus[status] = filteredOrders.filter(o => o.status === status).length;
    });

    // Count by method  
    Object.values(PAYMENT_METHOD).forEach(method => {
      stats.byMethod[method] = filteredOrders.filter(o => o.method === method).length;
    });

    // Count by type
    Object.values(ORDER_TYPE).forEach(type => {
      stats.byType[type] = filteredOrders.filter(o => o.type === type).length;
    });

    // Calculate auto-verification rate
    const totalVerified = filteredOrders.filter(o => o.paymentVerified).length;
    const autoVerified = filteredOrders.filter(o => o.metadata?.autoVerified || o.paymentVerifiedBy === 'auto_system').length;
    stats.autoVerificationRate = totalVerified > 0 ? (autoVerified / totalVerified) * 100 : 0;

    // Calculate average processing time
    const fulfilledOrders = filteredOrders.filter(o => o.fulfilled && o.fulfilledAt);
    if (fulfilledOrders.length > 0) {
      const totalProcessingTime = fulfilledOrders.reduce((sum, o) => {
        return sum + (new Date(o.fulfilledAt) - new Date(o.createdAt));
      }, 0);
      stats.avgProcessingTime = totalProcessingTime / fulfilledOrders.length / 1000 / 60; // minutes
    }

    return stats;
  }

  /**
   * Register event handler for real-time updates
   */
  onEvent(eventName, handler) {
    if (!this.eventHandlers.has(eventName)) {
      this.eventHandlers.set(eventName, []);
    }
    this.eventHandlers.get(eventName).push(handler);
  }

  /**
   * Emit event to all registered handlers
   */
  async emitEvent(eventName, data) {
    const handlers = this.eventHandlers.get(eventName) || [];
    
    for (const handler of handlers) {
      try {
        await handler(data);
      } catch (error) {
        if (this.TEST_MODE) {
          console.error(`[UNIFIED] Event handler error (${eventName}):`, error);
        }
      }
    }
  }

  /**
   * Internal methods
   */
  async getOrders() {
    await this.ensureStorageExists();
    try {
      const data = await fs.readFile(this.ordersFile, 'utf8');
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  async saveOrders(orders) {
    await this.ensureStorageExists();
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));
  }

  async createAuditEntry(orderId, action, userId, details) {
    await this.ensureStorageExists();

    const auditEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      orderId: orderId,
      action: action,
      userId: userId,
      details: details
    };

    try {
      const auditLog = JSON.parse(await fs.readFile(this.auditFile, 'utf8'));
      auditLog.push(auditEntry);
      await fs.writeFile(this.auditFile, JSON.stringify(auditLog, null, 2));
    } catch {
      await fs.writeFile(this.auditFile, JSON.stringify([auditEntry], null, 2));
    }
  }

  /**
   * Create order embed for Discord display
   */
  createOrderEmbed(order, includeUserInfo = true) {
    const statusColors = {
      [ORDER_STATUS.PENDING]: 0xffaa00,    // Orange
      [ORDER_STATUS.PAID]: 0x00aaff,       // Blue  
      [ORDER_STATUS.FULFILLED]: 0x00ff00   // Green
    };

    const statusEmojis = {
      [ORDER_STATUS.PENDING]: '⏳',
      [ORDER_STATUS.PAID]: '💳', 
      [ORDER_STATUS.FULFILLED]: '✅'
    };

    const embed = new EmbedBuilder()
      .setTitle(`${statusEmojis[order.status]} ${order.status.toUpperCase()} - ${order.id}`)
      .setColor(statusColors[order.status] || 0x666666)
      .addFields(
        { name: 'Item', value: order.itemLabel || order.itemKey, inline: true },
        { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true },
        { name: 'Method', value: order.method.toUpperCase(), inline: true }
      )
      .setTimestamp(new Date(order.createdAt));

    if (includeUserInfo) {
      embed.addFields({ name: 'User', value: `<@${order.userId}>`, inline: true });
    }

    if (order.teamId) {
      embed.addFields({ name: 'Team', value: order.teamId, inline: true });
    }

    if (order.playerName) {
      embed.addFields({ name: 'Player', value: order.playerName, inline: true });
    }

    if (order.paymentCode) {
      embed.addFields({ name: 'Payment Code', value: `\`${order.paymentCode}\``, inline: true });
    }

    // Add team branding if available
    if (order.teamId) {
      try {
        const teamLogo = teamUtils.getTeamLogo(order.teamId);
        if (teamLogo) {
          embed.setThumbnail(teamLogo);
        }
      } catch (error) {
        // Ignore team logo errors to prevent payment failures
        console.warn('Failed to get team logo:', error.message);
      }
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: 'TEST MODE - Unified Payment System' });
    }

    return embed;
  }

  /**
   * Validate order data
   */
  validateOrderData(orderData) {
    const required = ['type', 'userId', 'itemKey', 'amount', 'method'];
    const missing = required.filter(field => !orderData[field]);
    
    if (missing.length > 0) {
      throw new Error(`Missing required order fields: ${missing.join(', ')}`);
    }

    if (!Object.values(ORDER_TYPE).includes(orderData.type)) {
      throw new Error(`Invalid order type: ${orderData.type}`);
    }

    if (!Object.values(PAYMENT_METHOD).includes(orderData.method)) {
      throw new Error(`Invalid payment method: ${orderData.method}`);
    }

    if (orderData.amount <= 0) {
      throw new Error('Order amount must be greater than 0');
    }

    return true;
  }
}

module.exports = {
  UnifiedPaymentService,
  ORDER_STATUS,
  ORDER_TYPE, 
  PAYMENT_METHOD
};