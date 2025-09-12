/**
 * Transaction Manager
 * Handles atomic operations across JSON and SQLite storage
 */

const { saveDataSync } = require('./storage');
const sqliteStorage = require('./sqlite-storage');
const walletService = require('./wallet');

class TransactionManager {
  /**
   * Execute team claim with full rollback support
   */
  static async claimTeamTransaction(userId, teamKey, teamData, guild) {
    const backupData = {
      teams: null,
      users: null
    };
    
    try {
      // Create backups before any changes
      const { loadData } = require('./storage');
      backupData.teams = loadData('teams') || {};
      backupData.users = loadData('users') || {};
      
      return await sqliteStorage.transaction(() => {
        // 1. Save to SQLite first (atomic)
        sqliteStorage.saveTeam(teamKey, teamData);
        
        // 2. Save to JSON (with backup for rollback)
        const teams = { ...backupData.teams };
        const users = { ...backupData.users };
        
        teams[teamKey] = teamData;
        users[userId] = {
          teamKey: teamKey,
          tier: teamData.tier,
          claimedAt: teamData.claimedAt
        };
        
        saveDataSync('teams', teams);
        saveDataSync('users', users);
        
        // 3. Log the transaction
        sqliteStorage.auditLog('TEAM_CLAIM_SUCCESS', userId, `Claimed ${teamKey} for $${teamData.price}`);
        
        return { success: true, teamKey, price: teamData.price };
      });
      
    } catch (error) {
      console.error('Team claim transaction failed:', error);
      
      // Rollback JSON files
      if (backupData.teams) saveDataSync('teams', backupData.teams);
      if (backupData.users) saveDataSync('users', backupData.users);
      
      sqliteStorage.auditLog('TEAM_CLAIM_FAILED', userId, `Failed to claim ${teamKey}: ${error.message}`);
      
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Execute order processing with rollback
   */
  static async processOrderTransaction(orderId, newStatus, processedBy = null) {
    const backupData = {
      orders: null,
      prizepool: null
    };
    
    try {
      const { loadData } = require('./storage');
      backupData.orders = loadData('orders') || [];
      backupData.prizepool = loadData('prizepool') || { total: 0, contributions: [] };
      
      return await sqliteStorage.transaction(() => {
        // Find the order
        const orders = [...backupData.orders];
        const orderIndex = orders.findIndex(o => o.id === orderId);
        
        if (orderIndex === -1) {
          throw new Error('Order not found');
        }
        
        const order = orders[orderIndex];
        const oldStatus = order.status;
        
        // Update order status
        order.status = newStatus;
        order.processedBy = processedBy;
        order.processedAt = Date.now();
        
        // If approving order, add to prize pool
        if (newStatus === 'paid' || newStatus === 'fulfilled') {
          const contribution = walletService.addToPrizePool(
            order.userId,
            order.totalAmount || order.amount,
            order.description || 'Order Payment',
            order.teamKey
          );
          
          // Also save to SQLite
          sqliteStorage.addPrizeContribution(
            order.userId,
            order.totalAmount || order.amount,
            order.description || 'Order Payment',
            order.teamKey,
            orderId
          );
        }
        
        // Save updated orders
        sqliteStorage.saveOrder(order);
        saveDataSync('orders', orders);
        
        sqliteStorage.auditLog('ORDER_PROCESSED', processedBy, 
          `Order ${orderId} status changed: ${oldStatus} → ${newStatus}`);
        
        return { success: true, order, oldStatus };
      });
      
    } catch (error) {
      console.error('Order processing transaction failed:', error);
      
      // Rollback
      if (backupData.orders) saveDataSync('orders', backupData.orders);
      if (backupData.prizepool) saveDataSync('prizepool', backupData.prizepool);
      
      sqliteStorage.auditLog('ORDER_PROCESS_FAILED', processedBy, 
        `Failed to process order ${orderId}: ${error.message}`);
      
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Execute shop purchase with full transaction safety
   */
  static async shopPurchaseTransaction(userId, items, totalAmount, paymentMethod) {
    const backupData = {
      orders: null,
      purchases: null
    };
    
    try {
      const { loadData } = require('./storage');
      backupData.orders = loadData('orders') || [];
      backupData.purchases = loadData('purchases') || [];
      
      const orderId = this.generateOrderId();
      
      return await sqliteStorage.transaction(() => {
        // Create order record
        const order = {
          id: orderId,
          userId: userId,
          type: 'shop_purchase',
          amount: totalAmount,
          description: `Shop Purchase: ${items.map(i => i.name).join(', ')}`,
          status: 'pending',
          paymentMethod: paymentMethod,
          items: items,
          createdAt: Date.now()
        };
        
        // Save to both systems
        sqliteStorage.saveOrder(order);
        
        const orders = [...backupData.orders, order];
        saveDataSync('orders', orders);
        
        // Add to legacy purchases for compatibility
        const purchase = {
          userId: userId,
          items: items,
          totalPrice: totalAmount,
          purchaseDate: Date.now(),
          orderId: orderId
        };
        
        const purchases = [...backupData.purchases, purchase];
        saveDataSync('purchases', purchases);
        
        sqliteStorage.auditLog('SHOP_PURCHASE', userId, 
          `Created order ${orderId} for $${totalAmount}`);
        
        return { success: true, orderId, order };
      });
      
    } catch (error) {
      console.error('Shop purchase transaction failed:', error);
      
      // Rollback
      if (backupData.orders) saveDataSync('orders', backupData.orders);
      if (backupData.purchases) saveDataSync('purchases', backupData.purchases);
      
      sqliteStorage.auditLog('SHOP_PURCHASE_FAILED', userId, 
        `Shop purchase failed: ${error.message}`);
      
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Generate unique order ID
   */
  static generateOrderId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `ORDER-${random}${timestamp.slice(-4).toUpperCase()}`;
  }
  
  /**
   * Get transaction health status
   */
  static getHealthStatus() {
    try {
      const auditLogs = sqliteStorage.getAuditLogs(10);
      const failedTransactions = auditLogs.filter(log => 
        log.action.includes('FAILED')).length;
      
      return {
        healthy: failedTransactions < 3, // Less than 3 failures in last 10 operations
        recentFailures: failedTransactions,
        totalOperations: auditLogs.length
      };
    } catch (error) {
      return { healthy: false, error: error.message };
    }
  }
}

module.exports = TransactionManager;