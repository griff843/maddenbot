const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { teamUtils } = require('../../data/teams.js');

/**
 * Manual Payment Service
 * Handles Zelle, Chime "Pay Anyone", and Cash App P2P payments
 * with unique memo codes, receipt uploads, and staff approval workflows
 */

const MANUAL_PAYMENT_STATUS = {
  PENDING: 'PENDING',
  PAID: 'PAID',           // User claims payment was made
  VERIFIED: 'VERIFIED',   // Staff verified receipt
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  CANCELED: 'CANCELED'
};

const MANUAL_PAYMENT_METHODS = {
  ZELLE: 'zelle',
  CASHAPP: 'cashapp', 
  CHIME: 'chime'
};

class ManualPaymentService {
  constructor() {
    this.ordersFile = path.join(__dirname, '..', '..', 'storage', 'manual-orders.json');
    this.auditLogFile = path.join(__dirname, '..', '..', 'storage', 'manual-audit-log.json');
    this.TEST_MODE = process.env.TEST_MODE === 'true';
    
    // Payment method configurations
    this.paymentConfig = {
      [MANUAL_PAYMENT_METHODS.ZELLE]: {
        handle: process.env.MANUAL_ZELLE || 'test-zelle@example.com',
        displayName: 'Zelle',
        instructions: 'Send payment via Zelle to the provided email/phone number'
      },
      [MANUAL_PAYMENT_METHODS.CHIME]: {
        handle: process.env.MANUAL_CHIME || '$test-chime-handle',
        displayName: 'Chime Pay Anyone',
        instructions: 'Send payment via Chime Pay Anyone to the provided handle'
      },
      [MANUAL_PAYMENT_METHODS.CASHAPP]: {
        handle: process.env.MANUAL_CASHAPP || '$test-cashapp',
        displayName: 'Cash App P2P',
        instructions: 'Send payment via Cash App to the provided cashtag'
      }
    };
  }

  /**
   * Ensure storage directories and files exist
   */
  async ensureStorageExists() {
    try {
      await fs.access(this.ordersFile);
    } catch {
      await fs.writeFile(this.ordersFile, JSON.stringify([]));
    }

    try {
      await fs.access(this.auditLogFile);
    } catch {
      await fs.writeFile(this.auditLogFile, JSON.stringify([]));
    }
  }

  /**
   * Generate unique memo code in format: TEAM-ITEM-XXXX
   * @param {string} teamKey - Team abbreviation (e.g., 'JAX')
   * @param {string} itemKey - Item identifier (e.g., 'QB90XF')
   * @returns {string} Unique memo code
   */
  async generateMemoCode(teamKey, itemKey) {
    await this.ensureStorageExists();
    
    const teamAbbr = teamUtils.getTeamAbbreviation(teamKey) || teamKey.substring(0, 3).toUpperCase();
    let attempts = 0;
    const maxAttempts = 100;

    while (attempts < maxAttempts) {
      const suffix = Math.floor(1000 + Math.random() * 9000); // 4-digit random number
      const memoCode = `${teamAbbr}-${itemKey}-${suffix}`;
      
      // Check for collision
      const existingOrders = await this.getOrders();
      const collision = existingOrders.some(order => order.memoCode === memoCode);
      
      if (!collision) {
        if (this.TEST_MODE) {
          console.log(`[TEST] Generated memo code: ${memoCode} (attempt ${attempts + 1})`);
        }
        return memoCode;
      }
      
      attempts++;
    }

    // Fallback: use UUID suffix if collision detection fails
    const fallbackSuffix = uuidv4().substring(0, 4).toUpperCase();
    const fallbackMemo = `${teamAbbr}-${itemKey}-${fallbackSuffix}`;
    
    if (this.TEST_MODE) {
      console.log(`[TEST] Used fallback memo code after ${attempts} attempts: ${fallbackMemo}`);
    }
    
    return fallbackMemo;
  }

  /**
   * Create a new manual payment order
   * @param {Object} orderData - Order creation data
   * @returns {Object} Created order
   */
  async createManualOrder({ userId, teamId, itemKey, player, amount, method }) {
    if (!Object.values(MANUAL_PAYMENT_METHODS).includes(method)) {
      throw new Error(`Invalid payment method: ${method}`);
    }

    if (!this.paymentConfig[method]) {
      throw new Error(`Payment method not configured: ${method}`);
    }

    const memoCode = await this.generateMemoCode(teamId, itemKey);
    const orderId = `manual:${memoCode}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // 24 hours

    const order = {
      id: orderId,
      provider: 'manual',
      method: method,
      memoCode: memoCode,
      status: MANUAL_PAYMENT_STATUS.PENDING,
      userId: userId,
      teamId: teamId,
      itemKey: itemKey,
      player: player,
      amount: parseFloat(amount),
      attachments: [],
      createdAt: now,
      expiresAt: expiresAt,
      updatedAt: now,
      approvedBy: null,
      rejectedReason: null,
      transactionId: null // For receipt verification
    };

    // Save order
    const orders = await this.getOrders();
    orders.push(order);
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));

    // Audit log
    await this.logAudit({
      orderId: orderId,
      action: 'ORDER_CREATED',
      userId: userId,
      details: `Manual payment order created: ${method} - $${amount} - ${memoCode}`
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Created manual order: ${orderId}`);
      console.log(`[TEST] Memo: ${memoCode}, Amount: $${amount}, Method: ${method}`);
    }

    return order;
  }

  /**
   * Get payment instructions for a specific method
   * @param {string} method - Payment method
   * @param {number} amount - Payment amount
   * @param {string} memoCode - Memo code to include
   * @returns {EmbedBuilder} Payment instructions embed
   */
  getPaymentInstructions(method, amount, memoCode) {
    const config = this.paymentConfig[method];
    if (!config) {
      throw new Error(`Payment method not configured: ${method}`);
    }

    const embed = new EmbedBuilder()
      .setTitle('💳 Manual Payment — Pending')
      .setColor(0x00bfff)
      .setTimestamp();

    // Payment details section
    embed.addFields({
      name: '💰 Payment Details',
      value: [
        `**Amount:** $${amount.toFixed(2)}`,
        `**Method:** ${config.displayName}`,
        `**Memo Code:** \`${memoCode}\``
      ].join('\n'),
      inline: false
    });

    // Payment destination
    embed.addFields({
      name: `📱 ${config.displayName} Instructions`,
      value: [
        `**Send to:** \`${config.handle}\``,
        `**Amount:** $${amount.toFixed(2)}`,
        `**IMPORTANT:** Include memo code \`${memoCode}\` in the payment description/note`
      ].join('\n'),
      inline: false
    });

    // Method-specific instructions
    let methodInstructions = config.instructions;
    if (method === MANUAL_PAYMENT_METHODS.ZELLE) {
      methodInstructions += '\n• Use the memo field to include your memo code\n• Screenshot the payment confirmation';
    } else if (method === MANUAL_PAYMENT_METHODS.CHIME) {
      methodInstructions += '\n• Include memo code in the payment note\n• Screenshot the payment sent confirmation';
    } else if (method === MANUAL_PAYMENT_METHODS.CASHAPP) {
      methodInstructions += '\n• Include memo code in the payment note\n• Screenshot the payment receipt';
    }

    embed.addFields({
      name: '📋 How to Pay',
      value: methodInstructions,
      inline: false
    });

    // Next steps
    embed.addFields({
      name: '📤 After Payment',
      value: [
        '1. Take a screenshot of your payment confirmation',
        '2. Click "Upload Receipt" below to submit proof',
        '3. Staff will review and approve your payment',
        '4. Your purchase will be processed once approved'
      ].join('\n'),
      inline: false
    });

    // Expiration warning
    embed.addFields({
      name: '⏰ Important',
      value: `This payment window expires in 24 hours. Orders expire automatically if not completed.`,
      inline: false
    });

    embed.setFooter({ 
      text: '🔍 Staff approval required • Manual payment system'
    });

    return embed;
  }

  /**
   * Upload receipt for an order
   * @param {string} orderId - Order ID
   * @param {string} attachmentUrl - Receipt attachment URL
   * @param {string} transactionId - Optional transaction ID from receipt
   * @returns {Object} Updated order
   */
  async uploadReceipt(orderId, attachmentUrl, transactionId = null) {
    await this.ensureStorageExists();

    // Validate URL
    if (!this.isValidUrl(attachmentUrl)) {
      throw new Error('Invalid attachment URL provided');
    }

    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(order => order.id === orderId);
    
    if (orderIndex === -1) {
      throw new Error('Manual payment order not found');
    }

    const order = orders[orderIndex];
    
    if (order.status === MANUAL_PAYMENT_STATUS.EXPIRED) {
      throw new Error('Cannot upload receipt for expired order');
    }
    
    if (order.status === MANUAL_PAYMENT_STATUS.CANCELED) {
      throw new Error('Cannot upload receipt for canceled order');
    }

    // Add attachment
    const attachment = {
      url: attachmentUrl,
      uploadedAt: new Date().toISOString(),
      type: 'receipt'
    };

    order.attachments.push(attachment);
    if (transactionId) {
      order.transactionId = transactionId;
    }
    order.status = MANUAL_PAYMENT_STATUS.PAID;
    order.updatedAt = new Date().toISOString();

    orders[orderIndex] = order;
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));

    // Audit log
    await this.logAudit({
      orderId: orderId,
      action: 'RECEIPT_UPLOADED',
      userId: order.userId,
      details: `Receipt uploaded: ${attachmentUrl}${transactionId ? ` (TX: ${transactionId})` : ''}`
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Receipt uploaded for order: ${orderId}`);
      console.log(`[TEST] Attachment: ${attachmentUrl}`);
    }

    return order;
  }

  /**
   * Get manual order by ID
   * @param {string} orderId - Order ID
   * @returns {Object|null} Order or null if not found
   */
  async getManualOrder(orderId) {
    const orders = await this.getOrders();
    return orders.find(order => order.id === orderId) || null;
  }

  /**
   * Get all orders for a user
   * @param {string} userId - User ID
   * @returns {Array} User's orders
   */
  async getUserOrders(userId) {
    const orders = await this.getOrders();
    return orders.filter(order => order.userId === userId);
  }

  /**
   * Get orders by status
   * @param {string} status - Order status
   * @returns {Array} Orders with the specified status
   */
  async getOrdersByStatus(status) {
    const orders = await this.getOrders();
    return orders.filter(order => order.status === status);
  }

  /**
   * Mark expired orders as EXPIRED
   */
  async expireOldOrders() {
    await this.ensureStorageExists();
    
    const orders = await this.getOrders();
    const now = new Date();
    let expiredCount = 0;

    const updatedOrders = orders.map(order => {
      if (order.status === MANUAL_PAYMENT_STATUS.PENDING && 
          new Date(order.expiresAt) < now) {
        order.status = MANUAL_PAYMENT_STATUS.EXPIRED;
        order.updatedAt = new Date().toISOString();
        expiredCount++;
        return order;
      }
      return order;
    });

    if (expiredCount > 0) {
      await fs.writeFile(this.ordersFile, JSON.stringify(updatedOrders, null, 2));
      
      await this.logAudit({
        orderId: 'BULK_EXPIRE',
        action: 'ORDERS_EXPIRED',
        userId: 'system',
        details: `Expired ${expiredCount} orders due to timeout`
      });

      if (this.TEST_MODE) {
        console.log(`[TEST] Expired ${expiredCount} manual payment orders`);
      }
    }

    return expiredCount;
  }

  /**
   * Approve a manual payment (staff action)
   * @param {string} orderId - Order ID
   * @param {string} staffUserId - Staff member user ID
   * @param {string} notes - Optional approval notes
   * @returns {Object} Updated order
   */
  async approvePayment(orderId, staffUserId, notes = null) {
    await this.ensureStorageExists();

    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(order => order.id === orderId);
    
    if (orderIndex === -1) {
      throw new Error('Manual payment order not found');
    }

    const order = orders[orderIndex];
    
    if (order.status !== MANUAL_PAYMENT_STATUS.PAID) {
      throw new Error(`Cannot approve order with status: ${order.status}`);
    }

    order.status = MANUAL_PAYMENT_STATUS.VERIFIED;
    order.approvedBy = staffUserId;
    order.updatedAt = new Date().toISOString();
    if (notes) {
      order.approvalNotes = notes;
    }

    orders[orderIndex] = order;
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));

    await this.logAudit({
      orderId: orderId,
      action: 'PAYMENT_APPROVED',
      userId: order.userId,
      staffUserId: staffUserId,
      details: `Payment approved by staff${notes ? `: ${notes}` : ''}`
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Payment approved: ${orderId} by ${staffUserId}`);
    }

    return order;
  }

  /**
   * Reject a manual payment (staff action)
   * @param {string} orderId - Order ID
   * @param {string} staffUserId - Staff member user ID
   * @param {string} reason - Rejection reason
   * @returns {Object} Updated order
   */
  async rejectPayment(orderId, staffUserId, reason) {
    await this.ensureStorageExists();

    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(order => order.id === orderId);
    
    if (orderIndex === -1) {
      throw new Error('Manual payment order not found');
    }

    const order = orders[orderIndex];
    
    if (![MANUAL_PAYMENT_STATUS.PAID, MANUAL_PAYMENT_STATUS.PENDING].includes(order.status)) {
      throw new Error(`Cannot reject order with status: ${order.status}`);
    }

    order.status = MANUAL_PAYMENT_STATUS.REJECTED;
    order.rejectedReason = reason;
    order.updatedAt = new Date().toISOString();

    orders[orderIndex] = order;
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));

    await this.logAudit({
      orderId: orderId,
      action: 'PAYMENT_REJECTED',
      userId: order.userId,
      staffUserId: staffUserId,
      details: `Payment rejected: ${reason}`
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Payment rejected: ${orderId} by ${staffUserId} - ${reason}`);
    }

    return order;
  }

  /**
   * Cancel an order (user action)
   * @param {string} orderId - Order ID
   * @param {string} userId - User ID (for verification)
   * @returns {Object} Updated order
   */
  async cancelOrder(orderId, userId) {
    await this.ensureStorageExists();

    const orders = await this.getOrders();
    const orderIndex = orders.findIndex(order => order.id === orderId);
    
    if (orderIndex === -1) {
      throw new Error('Manual payment order not found');
    }

    const order = orders[orderIndex];
    
    if (order.userId !== userId) {
      throw new Error('You can only cancel your own orders');
    }

    if (![MANUAL_PAYMENT_STATUS.PENDING, MANUAL_PAYMENT_STATUS.PAID].includes(order.status)) {
      throw new Error(`Cannot cancel order with status: ${order.status}`);
    }

    order.status = MANUAL_PAYMENT_STATUS.CANCELED;
    order.updatedAt = new Date().toISOString();

    orders[orderIndex] = order;
    await fs.writeFile(this.ordersFile, JSON.stringify(orders, null, 2));

    await this.logAudit({
      orderId: orderId,
      action: 'ORDER_CANCELED',
      userId: userId,
      details: 'Order canceled by user'
    });

    if (this.TEST_MODE) {
      console.log(`[TEST] Order canceled: ${orderId} by user ${userId}`);
    }

    return order;
  }

  /**
   * Create Discord components (buttons) for manual payment order
   * @param {string} orderId - Order ID
   * @param {string} status - Current order status
   * @returns {ActionRowBuilder} Button components
   */
  createOrderButtons(orderId, status) {
    const actionRow = new ActionRowBuilder();

    if (status === MANUAL_PAYMENT_STATUS.PENDING) {
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`manual_upload_${orderId}`)
          .setLabel('📤 Upload Receipt')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`manual_cancel_${orderId}`)
          .setLabel('❌ Cancel')
          .setStyle(ButtonStyle.Danger)
      );
    } else if (status === MANUAL_PAYMENT_STATUS.PAID) {
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`manual_view_${orderId}`)
          .setLabel('👁️ View Receipt')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`manual_cancel_${orderId}`)
          .setLabel('❌ Cancel')
          .setStyle(ButtonStyle.Danger)
      );
    } else {
      // For completed, expired, rejected orders - just view button
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`manual_view_${orderId}`)
          .setLabel('👁️ View Details')
          .setStyle(ButtonStyle.Secondary)
      );
    }

    return actionRow;
  }

  /**
   * Create staff approval buttons for commissioners
   * @param {string} orderId - Order ID
   * @param {string} status - Current order status
   * @returns {ActionRowBuilder} Staff button components
   */
  createStaffButtons(orderId, status) {
    const actionRow = new ActionRowBuilder();

    if (status === MANUAL_PAYMENT_STATUS.PAID) {
      actionRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`manual_approve_${orderId}`)
          .setLabel('✅ Approve')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`manual_reject_${orderId}`)
          .setLabel('❌ Reject')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`manual_view_receipt_${orderId}`)
          .setLabel('👁️ View Receipt')
          .setStyle(ButtonStyle.Secondary)
      );
    }

    return actionRow;
  }

  /**
   * Get all orders (internal method)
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

  /**
   * Audit logging
   */
  async logAudit({ orderId, action, userId, staffUserId = null, details }) {
    await this.ensureStorageExists();

    const auditEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      orderId: orderId,
      action: action,
      userId: userId,
      staffUserId: staffUserId,
      details: details
    };

    try {
      const auditLog = JSON.parse(await fs.readFile(this.auditLogFile, 'utf8'));
      auditLog.push(auditEntry);
      await fs.writeFile(this.auditLogFile, JSON.stringify(auditLog, null, 2));
    } catch {
      await fs.writeFile(this.auditLogFile, JSON.stringify([auditEntry], null, 2));
    }
  }

  /**
   * Get audit log for an order
   */
  async getOrderAuditLog(orderId) {
    await this.ensureStorageExists();
    try {
      const auditLog = JSON.parse(await fs.readFile(this.auditLogFile, 'utf8'));
      return auditLog.filter(entry => entry.orderId === orderId)
                    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    } catch {
      return [];
    }
  }

  /**
   * Utility: Validate URL
   */
  isValidUrl(string) {
    try {
      const url = new URL(string);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  /**
   * Format order for display
   */
  formatOrderForDisplay(order) {
    const statusEmojis = {
      [MANUAL_PAYMENT_STATUS.PENDING]: '⏳',
      [MANUAL_PAYMENT_STATUS.PAID]: '💳',
      [MANUAL_PAYMENT_STATUS.VERIFIED]: '✅',
      [MANUAL_PAYMENT_STATUS.REJECTED]: '❌',
      [MANUAL_PAYMENT_STATUS.EXPIRED]: '⏰',
      [MANUAL_PAYMENT_STATUS.CANCELED]: '🚫'
    };

    return {
      ...order,
      statusEmoji: statusEmojis[order.status] || '❓',
      formattedAmount: `$${order.amount.toFixed(2)}`,
      shortId: order.memoCode,
      timeAgo: this.getTimeAgo(order.createdAt),
      methodDisplay: this.paymentConfig[order.method]?.displayName || order.method
    };
  }

  /**
   * Utility: Get time ago
   */
  getTimeAgo(timestamp) {
    const now = new Date();
    const then = new Date(timestamp);
    const diffMs = now - then;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) return `${diffDays}d ago`;
    if (diffHours > 0) return `${diffHours}h ago`;
    if (diffMins > 0) return `${diffMins}m ago`;
    return 'Just now';
  }

  /**
   * Get orders pending staff approval
   */
  async getPendingApprovals() {
    return await this.getOrdersByStatus(MANUAL_PAYMENT_STATUS.PAID);
  }

  /**
   * Get summary statistics
   */
  async getOrderStats() {
    const orders = await this.getOrders();
    const stats = {
      total: orders.length,
      byStatus: {},
      byMethod: {},
      totalValue: 0,
      pendingValue: 0
    };

    Object.values(MANUAL_PAYMENT_STATUS).forEach(status => {
      stats.byStatus[status] = 0;
    });

    Object.values(MANUAL_PAYMENT_METHODS).forEach(method => {
      stats.byMethod[method] = 0;
    });

    orders.forEach(order => {
      stats.byStatus[order.status]++;
      stats.byMethod[order.method]++;
      stats.totalValue += order.amount;
      
      if ([MANUAL_PAYMENT_STATUS.PENDING, MANUAL_PAYMENT_STATUS.PAID].includes(order.status)) {
        stats.pendingValue += order.amount;
      }
    });

    return stats;
  }
}

module.exports = {
  ManualPaymentService,
  MANUAL_PAYMENT_STATUS,
  MANUAL_PAYMENT_METHODS
};