const fs = require('fs').promises;
const path = require('path');
const { UnifiedPaymentService, ORDER_TYPE, ORDER_STATUS, PAYMENT_METHOD } = require('./unified-payment-service');
const config = require('../../config');

/**
 * Data Migration Service - Safely migrate legacy payment data to unified system
 * 
 * Handles migration from:
 * - pending-orders.json (legacy pending order system)
 * - manual-orders.json (legacy manual payment tracking)
 * - orders.json (if exists and needs restructuring)
 * 
 * To unified orders.json with new structure
 */

class DataMigrationService {
  constructor() {
    this.unifiedPaymentService = new UnifiedPaymentService();
    this.storageDir = path.join(__dirname, '..', '..', 'storage');
    this.backupDir = path.join(__dirname, '..', '..', 'backups', 'payment-migration');
    
    // Legacy file paths
    this.legacyFiles = {
      pendingOrders: path.join(this.storageDir, 'pending-orders.json'),
      manualOrders: path.join(this.storageDir, 'manual-orders.json'),
      oldOrders: path.join(this.storageDir, 'orders.json'),
      pendingAudit: path.join(this.storageDir, 'pending-orders-audit.json'),
      manualAudit: path.join(this.storageDir, 'manual-audit-log.json')
    };
  }

  /**
   * Execute complete migration process
   */
  async migrate(options = {}) {
    const { dryRun = false, createBackup = true } = options;
    
    console.log('🔄 Starting payment system migration...');
    console.log(`📊 Mode: ${dryRun ? 'DRY RUN' : 'LIVE MIGRATION'}`);
    
    try {
      // Step 1: Create backups
      if (createBackup && !dryRun) {
        await this.createBackup();
      }

      // Step 2: Load legacy data
      const legacyData = await this.loadLegacyData();
      
      // Step 3: Transform to unified format
      const unifiedOrders = await this.transformToUnifiedFormat(legacyData);
      
      // Step 4: Validate migration
      const validation = await this.validateMigration(legacyData, unifiedOrders);
      
      console.log('📊 Migration Summary:');
      console.log(`  Legacy orders found: ${validation.legacyCount}`);
      console.log(`  Unified orders created: ${validation.unifiedCount}`);
      console.log(`  Validation: ${validation.valid ? '✅ PASSED' : '❌ FAILED'}`);
      
      if (!validation.valid) {
        throw new Error(`Migration validation failed: ${validation.errors.join(', ')}`);
      }

      // Step 5: Write unified data (if not dry run)
      if (!dryRun) {
        await this.writeUnifiedData(unifiedOrders);
        console.log('✅ Migration completed successfully!');
        console.log('📝 Legacy files have been backed up and can be removed manually after verification.');
      } else {
        console.log('✅ Dry run completed successfully! No files were modified.');
      }

      return {
        success: true,
        legacyCount: validation.legacyCount,
        unifiedCount: validation.unifiedCount,
        backupLocation: createBackup ? this.backupDir : null
      };

    } catch (error) {
      console.error('❌ Migration failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create backup of all legacy files
   */
  async createBackup() {
    console.log('💾 Creating backup...');
    
    // Ensure backup directory exists
    await fs.mkdir(this.backupDir, { recursive: true });
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    
    for (const [name, filePath] of Object.entries(this.legacyFiles)) {
      try {
        await fs.access(filePath);
        const backupPath = path.join(this.backupDir, `${name}-${timestamp}.json`);
        await fs.copyFile(filePath, backupPath);
        console.log(`  ✅ Backed up ${name} to ${path.basename(backupPath)}`);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          console.log(`  ⚠️ Could not backup ${name}: ${error.message}`);
        }
      }
    }
    
    console.log('💾 Backup completed');
  }

  /**
   * Load all legacy payment data
   */
  async loadLegacyData() {
    const data = {
      pendingOrders: [],
      manualOrders: [],
      oldOrders: [],
      pendingAudit: [],
      manualAudit: []
    };

    for (const [name, filePath] of Object.entries(this.legacyFiles)) {
      try {
        const content = await fs.readFile(filePath, 'utf8');
        const parsed = JSON.parse(content);
        data[name] = Array.isArray(parsed) ? parsed : [];
        console.log(`📂 Loaded ${data[name].length} entries from ${name}`);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          console.log(`⚠️ Could not load ${name}: ${error.message}`);
        }
      }
    }

    return data;
  }

  /**
   * Transform legacy data to unified format
   */
  async transformToUnifiedFormat(legacyData) {
    const unifiedOrders = [];
    let orderIdCounter = 1000; // Start with 1000 to avoid conflicts

    // Transform pending orders
    for (const pendingOrder of legacyData.pendingOrders) {
      const unifiedOrder = this.transformPendingOrder(pendingOrder, orderIdCounter++);
      if (unifiedOrder) {
        unifiedOrders.push(unifiedOrder);
      }
    }

    // Transform manual orders  
    for (const manualOrder of legacyData.manualOrders) {
      const unifiedOrder = this.transformManualOrder(manualOrder, orderIdCounter++);
      if (unifiedOrder) {
        unifiedOrders.push(unifiedOrder);
      }
    }

    // Transform old orders (if they exist and need restructuring)
    for (const oldOrder of legacyData.oldOrders) {
      const unifiedOrder = this.transformOldOrder(oldOrder, orderIdCounter++);
      if (unifiedOrder) {
        unifiedOrders.push(unifiedOrder);
      }
    }

    console.log(`🔄 Transformed ${unifiedOrders.length} orders to unified format`);
    return unifiedOrders;
  }

  /**
   * Transform pending order to unified format
   */
  transformPendingOrder(pendingOrder, fallbackId) {
    try {
      // Map legacy status to unified status
      let status = ORDER_STATUS.PENDING;
      if (pendingOrder.status === 'FULFILLED') {
        status = ORDER_STATUS.FULFILLED;
      } else if (pendingOrder.status === 'VERIFIED' || pendingOrder.status === 'PAYMENT_RECEIVED') {
        status = ORDER_STATUS.PAID;
      }

      // Map order type
      let type = ORDER_TYPE.TEAM_CLAIM; // Most pending orders were team claims
      if (pendingOrder.type === 'dev_shop') {
        type = ORDER_TYPE.SHOP;
      }

      return {
        id: `ORDER-MIG${fallbackId}`,
        type: type,
        status: status,
        userId: pendingOrder.userId,
        teamId: pendingOrder.teamName || pendingOrder.teamKey,
        itemKey: pendingOrder.teamKey || 'migrated_item',
        itemLabel: pendingOrder.teamName ? `${pendingOrder.teamName} Team Claim` : 'Migrated Order',
        playerName: null,
        quantity: 1,
        amount: parseFloat(pendingOrder.amount) || 0,
        method: this.mapLegacyPaymentMethod(pendingOrder.metadata?.paymentMethod),
        paymentCode: `ORDER-MIG${fallbackId}`,
        createdAt: pendingOrder.createdAt || new Date().toISOString(),
        updatedAt: pendingOrder.updatedAt || new Date().toISOString(),
        expiresAt: pendingOrder.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentVerified: status !== ORDER_STATUS.PENDING,
        paymentVerifiedAt: pendingOrder.updatedAt || null,
        paymentVerifiedBy: 'migration_system',
        externalTransactionId: pendingOrder.metadata?.paypalOrderId || null,
        fulfilled: status === ORDER_STATUS.FULFILLED,
        fulfilledAt: status === ORDER_STATUS.FULFILLED ? pendingOrder.updatedAt || new Date().toISOString() : null,
        metadata: {
          ...pendingOrder.metadata,
          migratedFrom: 'pending-orders',
          migrationDate: new Date().toISOString(),
          version: '2.0',
          source: 'data-migration-service'
        }
      };
    } catch (error) {
      console.error('Error transforming pending order:', pendingOrder, error);
      return null;
    }
  }

  /**
   * Transform manual order to unified format
   */
  transformManualOrder(manualOrder, fallbackId) {
    try {
      return {
        id: `ORDER-MAN${fallbackId}`,
        type: ORDER_TYPE.SHOP, // Most manual orders were shop purchases
        status: ORDER_STATUS.FULFILLED, // Assume manual orders were completed
        userId: manualOrder.userId,
        teamId: manualOrder.teamId || 'Unknown',
        itemKey: manualOrder.itemKey || 'manual_item',
        itemLabel: manualOrder.itemLabel || manualOrder.description || 'Manual Order',
        playerName: manualOrder.playerName || null,
        quantity: manualOrder.quantity || 1,
        amount: parseFloat(manualOrder.amount) || 0,
        method: this.mapLegacyPaymentMethod(manualOrder.paymentMethod),
        paymentCode: `ORDER-MAN${fallbackId}`,
        createdAt: manualOrder.createdAt || new Date().toISOString(),
        updatedAt: manualOrder.updatedAt || new Date().toISOString(),
        expiresAt: manualOrder.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentVerified: true,
        paymentVerifiedAt: manualOrder.verifiedAt || manualOrder.updatedAt,
        paymentVerifiedBy: manualOrder.verifiedBy || 'migration_system',
        externalTransactionId: null,
        fulfilled: true,
        fulfilledAt: manualOrder.fulfilledAt || manualOrder.updatedAt || new Date().toISOString(),
        metadata: {
          ...manualOrder,
          migratedFrom: 'manual-orders',
          migrationDate: new Date().toISOString(),
          version: '2.0',
          source: 'data-migration-service'
        }
      };
    } catch (error) {
      console.error('Error transforming manual order:', manualOrder, error);
      return null;
    }
  }

  /**
   * Transform old order to unified format (if different structure)
   */
  transformOldOrder(oldOrder, fallbackId) {
    // If the old order already has the unified structure, return as-is
    if (oldOrder.metadata?.version === '2.0') {
      return oldOrder;
    }

    // Otherwise, transform similar to pending orders
    return this.transformPendingOrder(oldOrder, fallbackId);
  }

  /**
   * Map legacy payment method to unified constants
   */
  mapLegacyPaymentMethod(legacyMethod) {
    if (!legacyMethod) return PAYMENT_METHOD.ZELLE; // Default fallback

    switch (legacyMethod.toLowerCase()) {
      case 'paypal': return PAYMENT_METHOD.PAYPAL;
      case 'zelle': return PAYMENT_METHOD.ZELLE;
      case 'cashapp': 
      case 'cash_app':
      case 'cash app': return PAYMENT_METHOD.CASHAPP;
      case 'chime': return PAYMENT_METHOD.CHIME;
      default: return PAYMENT_METHOD.ZELLE; // Default fallback
    }
  }

  /**
   * Validate migration results
   */
  async validateMigration(legacyData, unifiedOrders) {
    const legacyCount = legacyData.pendingOrders.length + 
                       legacyData.manualOrders.length + 
                       legacyData.oldOrders.length;

    const validation = {
      legacyCount: legacyCount,
      unifiedCount: unifiedOrders.length,
      valid: true,
      errors: []
    };

    // Check that we didn't lose orders
    if (unifiedOrders.length < legacyCount * 0.9) { // Allow 10% loss for corrupted data
      validation.valid = false;
      validation.errors.push('Significant order loss detected during migration');
    }

    // Validate each unified order has required fields
    for (const order of unifiedOrders) {
      if (!order.id || !order.userId || !order.amount) {
        validation.valid = false;
        validation.errors.push(`Invalid order missing required fields: ${order.id || 'unknown'}`);
        break; // Don't spam errors
      }
    }

    return validation;
  }

  /**
   * Write unified data to storage
   */
  async writeUnifiedData(unifiedOrders) {
    const ordersPath = path.join(this.storageDir, 'orders.json');
    
    // Ensure storage directory exists
    await fs.mkdir(this.storageDir, { recursive: true });
    
    // Write unified orders
    await fs.writeFile(ordersPath, JSON.stringify(unifiedOrders, null, 2));
    
    console.log(`💾 Written ${unifiedOrders.length} unified orders to orders.json`);
  }

  /**
   * Get migration status
   */
  async getMigrationStatus() {
    const status = {
      hasLegacyData: false,
      hasUnifiedData: false,
      needsMigration: false,
      legacyFiles: {}
    };

    // Check for legacy files
    for (const [name, filePath] of Object.entries(this.legacyFiles)) {
      try {
        const stats = await fs.stat(filePath);
        status.legacyFiles[name] = {
          exists: true,
          size: stats.size,
          modified: stats.mtime
        };
        if (stats.size > 2) { // More than just "[]"
          status.hasLegacyData = true;
        }
      } catch (error) {
        status.legacyFiles[name] = { exists: false };
      }
    }

    // Check for unified data
    try {
      const ordersPath = path.join(this.storageDir, 'orders.json');
      const content = await fs.readFile(ordersPath, 'utf8');
      const orders = JSON.parse(content);
      status.hasUnifiedData = orders.length > 0;
    } catch (error) {
      status.hasUnifiedData = false;
    }

    status.needsMigration = status.hasLegacyData && !status.hasUnifiedData;

    return status;
  }
}

module.exports = {
  DataMigrationService
};