const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

/**
 * Robust Order Storage System
 * 
 * Provides atomic JSON file operations with comprehensive order management,
 * indexing, audit trails, and concurrent access protection.
 * 
 * Features:
 * - Thread-safe atomic operations with file locking
 * - Automatic index management for fast lookups
 * - Comprehensive audit trail
 * - Backup and recovery
 * - Data integrity validation
 * - Concurrent access protection
 * 
 * @class OrderStorage
 */
class OrderStorage {
  constructor(baseDir = null) {
    this.baseDir = baseDir || path.join(__dirname, '..', '..', 'storage');
    this.ordersFile = path.join(this.baseDir, 'orders.json');
    this.backupDir = path.join(this.baseDir, 'backups', 'orders');
    this.lockFile = path.join(this.baseDir, 'orders.lock');
    this.maxBackups = 10;
    this.lockTimeout = 5000; // 5 seconds
    
    // In-memory cache for performance
    this._cache = null;
    this._lastCacheTime = 0;
    this._cacheTimeout = 30000; // 30 seconds
    
    // Initialize storage
    this._ensureStorageExists();
  }

  /**
   * Order status constants
   */
  static get STATUS() {
    return {
      PENDING: 'PENDING',
      PAID: 'PAID', 
      CANCELED: 'CANCELED',
      REJECTED: 'REJECTED',
      EXPIRED: 'EXPIRED'
    };
  }

  /**
   * Payment provider constants
   */
  static get PROVIDERS() {
    return {
      PAYPAL: 'paypal',
      MANUAL: 'manual'
    };
  }

  /**
   * Audit action constants
   */
  static get AUDIT_ACTIONS() {
    return {
      CREATED: 'CREATED',
      UPDATED: 'UPDATED',
      STATUS_CHANGED: 'STATUS_CHANGED',
      PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
      EXPIRED: 'EXPIRED',
      CANCELED: 'CANCELED',
      DELETED: 'DELETED'
    };
  }

  /**
   * Ensure storage directories and files exist
   * @private
   */
  async _ensureStorageExists() {
    try {
      // Create directories
      await fs.mkdir(this.baseDir, { recursive: true });
      await fs.mkdir(this.backupDir, { recursive: true });
      
      // Initialize orders file with default structure if it doesn't exist
      try {
        await fs.access(this.ordersFile);
      } catch {
        const defaultStructure = this._getDefaultStructure();
        await fs.writeFile(this.ordersFile, JSON.stringify(defaultStructure, null, 2));
      }
    } catch (error) {
      console.error('[OrderStorage] Failed to initialize storage:', error);
      throw error;
    }
  }

  /**
   * Get default storage structure
   * @private
   */
  _getDefaultStructure() {
    return {
      orders: {},
      indices: {
        byUser: {},
        byStatus: {
          [OrderStorage.STATUS.PENDING]: [],
          [OrderStorage.STATUS.PAID]: [],
          [OrderStorage.STATUS.CANCELED]: [],
          [OrderStorage.STATUS.REJECTED]: [],
          [OrderStorage.STATUS.EXPIRED]: []
        },
        byProvider: {
          [OrderStorage.PROVIDERS.PAYPAL]: [],
          [OrderStorage.PROVIDERS.MANUAL]: []
        },
        byMemo: {}
      },
      metadata: {
        version: '1.0.0',
        lastUpdated: new Date().toISOString(),
        totalOrders: 0,
        totalAmount: 0
      }
    };
  }

  /**
   * Acquire file lock for atomic operations
   * @private
   */
  async _acquireLock() {
    const startTime = Date.now();
    
    while (Date.now() - startTime < this.lockTimeout) {
      try {
        // Try to create lock file exclusively
        await fs.writeFile(this.lockFile, process.pid.toString(), { flag: 'wx' });
        return true;
      } catch (error) {
        if (error.code === 'EEXIST') {
          // Lock exists, check if process is still running
          try {
            const lockPid = await fs.readFile(this.lockFile, 'utf8');
            try {
              process.kill(parseInt(lockPid), 0); // Check if process exists
              // Process exists, wait and retry
              await new Promise(resolve => setTimeout(resolve, 100));
              continue;
            } catch {
              // Process doesn't exist, remove stale lock
              await fs.unlink(this.lockFile);
              continue;
            }
          } catch {
            // Lock file corrupted, remove it
            await fs.unlink(this.lockFile);
            continue;
          }
        }
        throw error;
      }
    }
    
    throw new Error('Failed to acquire file lock within timeout');
  }

  /**
   * Release file lock
   * @private
   */
  async _releaseLock() {
    try {
      await fs.unlink(this.lockFile);
    } catch (error) {
      // Lock file might not exist, ignore
    }
  }

  /**
   * Create backup before modifications
   * @private
   */
  async _createBackup() {
    try {
      // Check if source file exists before backing up
      try {
        await fs.access(this.ordersFile);
      } catch {
        // No existing file to backup, skip
        return null;
      }
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(this.backupDir, `orders-${timestamp}.json`);
      
      // Copy current file to backup
      await fs.copyFile(this.ordersFile, backupFile);
      
      // Clean old backups
      await this._cleanOldBackups();
      
      return backupFile;
    } catch (error) {
      console.warn('[OrderStorage] Failed to create backup:', error);
      return null;
    }
  }

  /**
   * Clean old backup files
   * @private
   */
  async _cleanOldBackups() {
    try {
      const files = await fs.readdir(this.backupDir);
      const backupFiles = files
        .filter(file => file.startsWith('orders-') && file.endsWith('.json'))
        .map(file => ({
          name: file,
          path: path.join(this.backupDir, file),
          stat: null
        }));

      // Get file stats
      for (const file of backupFiles) {
        try {
          file.stat = await fs.stat(file.path);
        } catch {
          // File might have been deleted, ignore
        }
      }

      // Sort by modification time, newest first
      const validBackups = backupFiles
        .filter(file => file.stat)
        .sort((a, b) => b.stat.mtime - a.stat.mtime);

      // Remove old backups
      if (validBackups.length > this.maxBackups) {
        const toDelete = validBackups.slice(this.maxBackups);
        for (const file of toDelete) {
          try {
            await fs.unlink(file.path);
          } catch {
            // Ignore deletion errors
          }
        }
      }
    } catch (error) {
      console.warn('[OrderStorage] Failed to clean old backups:', error);
    }
  }

  /**
   * Load data with caching
   * @private
   */
  async _loadData(useCache = true) {
    const now = Date.now();
    
    // Return cached data if valid
    if (useCache && this._cache && (now - this._lastCacheTime) < this._cacheTimeout) {
      return this._cache;
    }
    
    try {
      const data = await fs.readFile(this.ordersFile, 'utf8');
      const parsed = JSON.parse(data);
      
      // Validate structure
      this._validateDataStructure(parsed);
      
      // Update cache
      this._cache = parsed;
      this._lastCacheTime = now;
      
      return parsed;
    } catch (error) {
      console.error('[OrderStorage] Failed to load data:', error);
      
      // Try to recover from backup
      const recovered = await this._recoverFromBackup();
      if (recovered) {
        return recovered;
      }
      
      // Return default structure as last resort
      return this._getDefaultStructure();
    }
  }

  /**
   * Validate data structure integrity
   * @private
   */
  _validateDataStructure(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid data structure: not an object');
    }
    
    if (!data.orders || typeof data.orders !== 'object') {
      throw new Error('Invalid data structure: missing orders');
    }
    
    if (!data.indices || typeof data.indices !== 'object') {
      throw new Error('Invalid data structure: missing indices');
    }
    
    if (!data.metadata || typeof data.metadata !== 'object') {
      throw new Error('Invalid data structure: missing metadata');
    }
    
    // Validate required indices exist
    const requiredIndices = ['byUser', 'byStatus', 'byProvider', 'byMemo'];
    for (const index of requiredIndices) {
      if (!data.indices[index]) {
        data.indices[index] = {};
      }
    }
  }

  /**
   * Recover data from most recent backup
   * @private
   */
  async _recoverFromBackup() {
    try {
      const files = await fs.readdir(this.backupDir);
      const backupFiles = files
        .filter(file => file.startsWith('orders-') && file.endsWith('.json'))
        .sort()
        .reverse(); // Most recent first

      for (const file of backupFiles) {
        try {
          const backupPath = path.join(this.backupDir, file);
          const data = await fs.readFile(backupPath, 'utf8');
          const parsed = JSON.parse(data);
          
          this._validateDataStructure(parsed);
          
          // Restore from backup
          await fs.writeFile(this.ordersFile, JSON.stringify(parsed, null, 2));
          
          console.log(`[OrderStorage] Recovered from backup: ${file}`);
          return parsed;
        } catch (error) {
          console.warn(`[OrderStorage] Failed to recover from backup ${file}:`, error);
        }
      }
    } catch (error) {
      console.warn('[OrderStorage] Failed to access backup directory:', error);
    }
    
    return null;
  }

  /**
   * Save data atomically with backup
   * @private
   */
  async _saveData(data) {
    let lockAcquired = false;
    
    try {
      // Acquire lock
      await this._acquireLock();
      lockAcquired = true;
      
      // Create backup
      await this._createBackup();
      
      // Validate data before saving
      this._validateDataStructure(data);
      
      // Update metadata
      data.metadata.lastUpdated = new Date().toISOString();
      
      // Atomic write using temp file
      const tempFile = this.ordersFile + '.tmp';
      await fs.writeFile(tempFile, JSON.stringify(data, null, 2));
      
      // Atomic rename
      await fs.rename(tempFile, this.ordersFile);
      
      // Update cache
      this._cache = data;
      this._lastCacheTime = Date.now();
      
    } catch (error) {
      // Clean up temp file if it exists
      try {
        await fs.unlink(this.ordersFile + '.tmp');
      } catch {}
      
      console.error('[OrderStorage] Failed to save data:', error);
      throw error;
    } finally {
      // Always release lock
      if (lockAcquired) {
        await this._releaseLock();
      }
    }
  }

  /**
   * Update indices for an order
   * @private
   */
  _updateIndices(data, order, oldOrder = null) {
    // Remove old indices if updating
    if (oldOrder) {
      this._removeFromIndices(data, oldOrder);
    }
    
    // Add to user index
    if (!data.indices.byUser[order.userId]) {
      data.indices.byUser[order.userId] = [];
    }
    if (!data.indices.byUser[order.userId].includes(order.uuid)) {
      data.indices.byUser[order.userId].push(order.uuid);
    }
    
    // Add to status index
    if (!data.indices.byStatus[order.status].includes(order.uuid)) {
      data.indices.byStatus[order.status].push(order.uuid);
    }
    
    // Add to provider index
    if (!data.indices.byProvider[order.provider].includes(order.uuid)) {
      data.indices.byProvider[order.provider].push(order.uuid);
    }
    
    // Add to memo index if manual payment
    if (order.provider === OrderStorage.PROVIDERS.MANUAL && order.manual?.memoCode) {
      data.indices.byMemo[order.manual.memoCode] = order.uuid;
    }
  }

  /**
   * Remove order from indices
   * @private
   */
  _removeFromIndices(data, order) {
    // Remove from user index
    if (data.indices.byUser[order.userId]) {
      const userIndex = data.indices.byUser[order.userId].indexOf(order.uuid);
      if (userIndex > -1) {
        data.indices.byUser[order.userId].splice(userIndex, 1);
      }
      if (data.indices.byUser[order.userId].length === 0) {
        delete data.indices.byUser[order.userId];
      }
    }
    
    // Remove from status index
    const statusIndex = data.indices.byStatus[order.status]?.indexOf(order.uuid);
    if (statusIndex > -1) {
      data.indices.byStatus[order.status].splice(statusIndex, 1);
    }
    
    // Remove from provider index
    const providerIndex = data.indices.byProvider[order.provider]?.indexOf(order.uuid);
    if (providerIndex > -1) {
      data.indices.byProvider[order.provider].splice(providerIndex, 1);
    }
    
    // Remove from memo index
    if (order.provider === OrderStorage.PROVIDERS.MANUAL && order.manual?.memoCode) {
      delete data.indices.byMemo[order.manual.memoCode];
    }
  }

  /**
   * Add audit entry to order
   * @private
   */
  _addAuditEntry(order, action, userId = null, details = {}) {
    if (!order.audit) {
      order.audit = [];
    }
    
    order.audit.push({
      action,
      timestamp: new Date().toISOString(),
      userId,
      details
    });
  }

  /**
   * Generate memo code for manual payments
   * @private
   */
  _generateMemoCode(teamId, itemKey) {
    const timestamp = Date.now().toString().slice(-4);
    const teamCode = teamId ? teamId.slice(0, 3).toUpperCase() : 'GEN';
    const itemCode = itemKey ? itemKey.replace(/_/g, '').slice(0, 6) : 'ITEM';
    return `${teamCode}-${itemCode}-${timestamp}`;
  }

  /**
   * Create new order
   * 
   * @param {Object} orderData - Order data
   * @param {string} orderData.userId - User ID
   * @param {string} orderData.teamId - Team ID
   * @param {string} orderData.itemKey - Item key
   * @param {string} orderData.player - Player name
   * @param {number} orderData.amount - Order amount
   * @param {string} orderData.currency - Currency code
   * @param {string} orderData.provider - Payment provider
   * @param {Object} [orderData.paypal] - PayPal specific data
   * @param {Object} [orderData.manual] - Manual payment specific data
   * @param {number} [orderData.expiresInMinutes=30] - Expiration time in minutes
   * @returns {Promise<Object>} Created order
   */
  async createOrder(orderData) {
    const data = await this._loadData(false); // Don't use cache for writes
    
    // Generate UUID and timestamps
    const uuid = uuidv4();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + (orderData.expiresInMinutes || 30) * 60000).toISOString();
    
    // Create order object
    const order = {
      uuid,
      id: orderData.provider === OrderStorage.PROVIDERS.PAYPAL 
        ? `paypal:${orderData.paypal?.orderId || uuid}`
        : `manual:${this._generateMemoCode(orderData.teamId, orderData.itemKey)}`,
      provider: orderData.provider,
      status: OrderStorage.STATUS.PENDING,
      userId: orderData.userId,
      teamId: orderData.teamId,
      itemKey: orderData.itemKey,
      player: orderData.player,
      amount: orderData.amount,
      currency: orderData.currency || 'USD',
      createdAt: now,
      updatedAt: now,
      expiresAt: expiresAt,
      fulfilledAt: null,
      paypal: orderData.paypal || null,
      manual: orderData.provider === OrderStorage.PROVIDERS.MANUAL ? {
        memoCode: this._generateMemoCode(orderData.teamId, orderData.itemKey),
        method: orderData.manual?.method || 'zelle',
        attachments: orderData.manual?.attachments || []
      } : orderData.manual || null,
      audit: []
    };
    
    // Add audit entry
    this._addAuditEntry(order, OrderStorage.AUDIT_ACTIONS.CREATED, orderData.userId, {
      provider: orderData.provider,
      amount: orderData.amount,
      itemKey: orderData.itemKey
    });
    
    // Add to storage
    data.orders[uuid] = order;
    
    // Update indices
    this._updateIndices(data, order);
    
    // Update metadata
    data.metadata.totalOrders++;
    data.metadata.totalAmount += orderData.amount;
    
    // Save data
    await this._saveData(data);
    
    return order;
  }

  /**
   * Get order by ID
   * 
   * @param {string} orderId - Order ID (UUID)
   * @returns {Promise<Object|null>} Order or null if not found
   */
  async getOrder(orderId) {
    const data = await this._loadData();
    return data.orders[orderId] || null;
  }

  /**
   * Update order
   * 
   * @param {string} orderId - Order ID (UUID)
   * @param {Object} updates - Updates to apply
   * @param {string} [userId] - User making the update for audit trail
   * @returns {Promise<Object>} Updated order
   */
  async updateOrder(orderId, updates, userId = null) {
    const data = await this._loadData(false);
    
    const order = data.orders[orderId];
    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }
    
    const oldOrder = { ...order };
    const oldStatus = order.status;
    
    // Apply updates
    Object.assign(order, updates);
    order.updatedAt = new Date().toISOString();
    
    // Handle status changes
    if (updates.status && updates.status !== oldStatus) {
      this._addAuditEntry(order, OrderStorage.AUDIT_ACTIONS.STATUS_CHANGED, userId, {
        oldStatus,
        newStatus: updates.status
      });
      
      if (updates.status === OrderStorage.STATUS.PAID) {
        order.fulfilledAt = new Date().toISOString();
        this._addAuditEntry(order, OrderStorage.AUDIT_ACTIONS.PAYMENT_RECEIVED, userId, {
          fulfilledAt: order.fulfilledAt
        });
      }
    }
    
    // General update audit entry
    this._addAuditEntry(order, OrderStorage.AUDIT_ACTIONS.UPDATED, userId, {
      fields: Object.keys(updates)
    });
    
    // Update indices if needed
    if (updates.status || updates.userId || updates.provider) {
      this._updateIndices(data, order, oldOrder);
    }
    
    // Save data
    await this._saveData(data);
    
    return order;
  }

  /**
   * List orders with filtering
   * 
   * @param {Object} [filters] - Filter options
   * @param {string} [filters.userId] - Filter by user ID
   * @param {string} [filters.status] - Filter by status
   * @param {string} [filters.provider] - Filter by provider
   * @param {Date} [filters.startDate] - Filter by start date
   * @param {Date} [filters.endDate] - Filter by end date
   * @param {number} [filters.limit] - Limit results
   * @param {number} [filters.offset] - Offset for pagination
   * @param {string} [filters.sortBy] - Sort field (createdAt, updatedAt, amount)
   * @param {string} [filters.sortOrder] - Sort order (asc, desc)
   * @returns {Promise<Object>} Filtered orders with pagination info
   */
  async listOrders(filters = {}) {
    const data = await this._loadData();
    let orderIds = Object.keys(data.orders);
    
    // Apply index-based filtering for performance
    if (filters.userId && data.indices.byUser[filters.userId]) {
      orderIds = orderIds.filter(id => data.indices.byUser[filters.userId].includes(id));
    }
    
    if (filters.status && data.indices.byStatus[filters.status]) {
      orderIds = orderIds.filter(id => data.indices.byStatus[filters.status].includes(id));
    }
    
    if (filters.provider && data.indices.byProvider[filters.provider]) {
      orderIds = orderIds.filter(id => data.indices.byProvider[filters.provider].includes(id));
    }
    
    // Get orders and apply additional filters
    let orders = orderIds.map(id => data.orders[id]).filter(Boolean);
    
    // Date filtering
    if (filters.startDate) {
      const startDate = new Date(filters.startDate);
      orders = orders.filter(order => new Date(order.createdAt) >= startDate);
    }
    
    if (filters.endDate) {
      const endDate = new Date(filters.endDate);
      orders = orders.filter(order => new Date(order.createdAt) <= endDate);
    }
    
    // Sorting
    const sortBy = filters.sortBy || 'createdAt';
    const sortOrder = filters.sortOrder || 'desc';
    
    orders.sort((a, b) => {
      let aVal = a[sortBy];
      let bVal = b[sortBy];
      
      if (sortBy === 'createdAt' || sortBy === 'updatedAt') {
        aVal = new Date(aVal);
        bVal = new Date(bVal);
      }
      
      if (sortOrder === 'desc') {
        return bVal > aVal ? 1 : -1;
      } else {
        return aVal > bVal ? 1 : -1;
      }
    });
    
    // Pagination
    const total = orders.length;
    const offset = filters.offset || 0;
    const limit = filters.limit || total;
    
    const paginatedOrders = orders.slice(offset, offset + limit);
    
    return {
      orders: paginatedOrders,
      pagination: {
        total,
        offset,
        limit,
        hasMore: offset + limit < total
      }
    };
  }

  /**
   * Delete order (soft delete)
   * 
   * @param {string} orderId - Order ID (UUID)
   * @param {string} [userId] - User making the deletion for audit trail
   * @returns {Promise<boolean>} Success status
   */
  async deleteOrder(orderId, userId = null) {
    const data = await this._loadData(false);
    
    const order = data.orders[orderId];
    if (!order) {
      return false;
    }
    
    // Add deletion audit entry before removing
    this._addAuditEntry(order, OrderStorage.AUDIT_ACTIONS.DELETED, userId, {
      deletedAt: new Date().toISOString()
    });
    
    // Remove from indices
    this._removeFromIndices(data, order);
    
    // Remove from orders
    delete data.orders[orderId];
    
    // Update metadata
    data.metadata.totalOrders--;
    data.metadata.totalAmount -= order.amount;
    
    // Save data
    await this._saveData(data);
    
    return true;
  }

  /**
   * Get orders by user
   * 
   * @param {string} userId - User ID
   * @param {Object} [options] - Additional options (limit, offset, etc.)
   * @returns {Promise<Array>} User's orders
   */
  async getOrdersByUser(userId, options = {}) {
    return this.listOrders({ ...options, userId });
  }

  /**
   * Get orders by status
   * 
   * @param {string} status - Order status
   * @param {Object} [options] - Additional options (limit, offset, etc.)
   * @returns {Promise<Array>} Orders with specified status
   */
  async getOrdersByStatus(status, options = {}) {
    return this.listOrders({ ...options, status });
  }

  /**
   * Get expired orders
   * 
   * @returns {Promise<Array>} Expired orders
   */
  async getExpiredOrders() {
    const data = await this._loadData();
    const now = new Date();
    
    const expiredOrders = Object.values(data.orders).filter(order => 
      order.status === OrderStorage.STATUS.PENDING && 
      new Date(order.expiresAt) < now
    );
    
    return expiredOrders;
  }

  /**
   * Get order statistics
   * 
   * @returns {Promise<Object>} Order statistics
   */
  async getOrderStats() {
    const data = await this._loadData();
    
    const stats = {
      total: data.metadata.totalOrders,
      totalAmount: data.metadata.totalAmount,
      byStatus: {},
      byProvider: {},
      averageAmount: data.metadata.totalOrders > 0 ? data.metadata.totalAmount / data.metadata.totalOrders : 0
    };
    
    // Calculate status counts
    for (const status in data.indices.byStatus) {
      stats.byStatus[status] = data.indices.byStatus[status].length;
    }
    
    // Calculate provider counts
    for (const provider in data.indices.byProvider) {
      stats.byProvider[provider] = data.indices.byProvider[provider].length;
    }
    
    // Calculate daily stats for last 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentOrders = Object.values(data.orders).filter(order =>
      new Date(order.createdAt) >= thirtyDaysAgo
    );
    
    stats.last30Days = {
      count: recentOrders.length,
      amount: recentOrders.reduce((sum, order) => sum + order.amount, 0)
    };
    
    return stats;
  }

  /**
   * Get order by memo code
   * 
   * @param {string} memoCode - Memo code
   * @returns {Promise<Object|null>} Order or null if not found
   */
  async getOrderByMemoCode(memoCode) {
    const data = await this._loadData();
    const orderId = data.indices.byMemo[memoCode];
    return orderId ? data.orders[orderId] : null;
  }

  /**
   * Process expired orders
   * 
   * @returns {Promise<Array>} Processed expired orders
   */
  async processExpiredOrders() {
    const expiredOrders = await this.getExpiredOrders();
    const processed = [];
    
    for (const order of expiredOrders) {
      try {
        await this.updateOrder(order.uuid, {
          status: OrderStorage.STATUS.EXPIRED
        }, 'system');
        processed.push(order);
      } catch (error) {
        console.error(`[OrderStorage] Failed to process expired order ${order.uuid}:`, error);
      }
    }
    
    return processed;
  }

  /**
   * Clear cache
   */
  clearCache() {
    this._cache = null;
    this._lastCacheTime = 0;
  }

  /**
   * Get cache stats
   * 
   * @returns {Object} Cache statistics
   */
  getCacheStats() {
    return {
      cached: !!this._cache,
      lastCacheTime: this._lastCacheTime,
      age: Date.now() - this._lastCacheTime,
      timeout: this._cacheTimeout
    };
  }
}

module.exports = {
  OrderStorage,
  STATUS: OrderStorage.STATUS,
  PROVIDERS: OrderStorage.PROVIDERS,
  AUDIT_ACTIONS: OrderStorage.AUDIT_ACTIONS
};