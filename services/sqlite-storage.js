/**
 * SQLite Storage Service
 * Simple database layer for critical operations with transaction support
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'storage');
const DB_PATH = path.join(DB_DIR, 'madden-bot.db');

class SQLiteStorage {
  constructor() {
    // Ensure directory exists
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    
    this.db = new Database(DB_PATH);
    this.db.pragma('journal_mode = WAL'); // Better performance
    this.initializeTables();
  }
  
  /**
   * Initialize database tables
   */
  initializeTables() {
    // Teams table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY,
        owner_id TEXT,
        claimed_at INTEGER,
        price INTEGER,
        tier TEXT,
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER DEFAULT (strftime('%s', 'now'))
      )
    `);
    
    // Orders table for critical payment operations
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'pending',
        payment_method TEXT,
        created_at INTEGER DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER DEFAULT (strftime('%s', 'now'))
      )
    `);
    
    // Prize pool contributions
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS prize_contributions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT,
        team_key TEXT,
        order_id TEXT,
        created_at INTEGER DEFAULT (strftime('%s', 'now'))
      )
    `);
    
    // Audit log
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        user_id TEXT,
        details TEXT,
        created_at INTEGER DEFAULT (strftime('%s', 'now'))
      )
    `);
    
    console.log('📊 SQLite database initialized');
  }
  
  /**
   * Execute transaction with automatic rollback on error
   */
  transaction(operations) {
    const transaction = this.db.transaction(() => {
      return operations();
    });
    
    try {
      return transaction();
    } catch (error) {
      console.error('Transaction failed, rolling back:', error);
      throw error;
    }
  }
  
  /**
   * Save team with transaction safety
   */
  saveTeam(teamId, data) {
    return this.transaction(() => {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO teams (id, owner_id, claimed_at, price, tier, updated_at)
        VALUES (?, ?, ?, ?, ?, strftime('%s', 'now'))
      `);
      
      stmt.run(teamId, data.ownerId, data.claimedAt, data.price, data.tier);
      
      this.auditLog('TEAM_SAVED', data.ownerId, `Team ${teamId} saved`);
      return true;
    });
  }
  
  /**
   * Save order with transaction safety
   */
  saveOrder(order) {
    return this.transaction(() => {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO orders (id, user_id, type, amount, description, status, payment_method, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, strftime('%s', 'now'))
      `);
      
      stmt.run(
        order.id,
        order.userId,
        order.type,
        order.amount,
        order.description,
        order.status,
        order.paymentMethod
      );
      
      this.auditLog('ORDER_SAVED', order.userId, `Order ${order.id} saved with status ${order.status}`);
      return true;
    });
  }
  
  /**
   * Add prize pool contribution with transaction
   */
  addPrizeContribution(userId, amount, reason, teamKey = null, orderId = null) {
    return this.transaction(() => {
      const stmt = this.db.prepare(`
        INSERT INTO prize_contributions (user_id, amount, reason, team_key, order_id)
        VALUES (?, ?, ?, ?, ?)
      `);
      
      const result = stmt.run(userId, amount, reason, teamKey, orderId);
      
      this.auditLog('PRIZE_CONTRIBUTION', userId, `Added $${amount} to prize pool: ${reason}`);
      return result.lastInsertRowid;
    });
  }
  
  /**
   * Get team by ID
   */
  getTeam(teamId) {
    const stmt = this.db.prepare('SELECT * FROM teams WHERE id = ?');
    return stmt.get(teamId);
  }
  
  /**
   * Get order by ID
   */
  getOrder(orderId) {
    const stmt = this.db.prepare('SELECT * FROM orders WHERE id = ?');
    return stmt.get(orderId);
  }
  
  /**
   * Get pending orders
   */
  getPendingOrders() {
    const stmt = this.db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC');
    return stmt.all('pending');
  }
  
  /**
   * Get prize pool total
   */
  getPrizePoolTotal() {
    const stmt = this.db.prepare('SELECT SUM(amount) as total FROM prize_contributions');
    const result = stmt.get();
    return result.total || 0;
  }
  
  /**
   * Get recent contributions
   */
  getRecentContributions(limit = 5) {
    const stmt = this.db.prepare(`
      SELECT * FROM prize_contributions 
      ORDER BY created_at DESC 
      LIMIT ?
    `);
    return stmt.all(limit);
  }
  
  /**
   * Log audit event
   */
  auditLog(action, userId = null, details = null) {
    const stmt = this.db.prepare(`
      INSERT INTO audit_log (action, user_id, details)
      VALUES (?, ?, ?)
    `);
    
    stmt.run(action, userId, details);
  }
  
  /**
   * Get audit logs
   */
  getAuditLogs(limit = 50) {
    const stmt = this.db.prepare(`
      SELECT * FROM audit_log 
      ORDER BY created_at DESC 
      LIMIT ?
    `);
    return stmt.all(limit);
  }
  
  /**
   * Close database connection
   */
  close() {
    this.db.close();
  }
  
  /**
   * Create backup of database
   */
  backup(backupPath) {
    return this.db.backup(backupPath);
  }
}

module.exports = new SQLiteStorage();