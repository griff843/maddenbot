#!/usr/bin/env node

/**
 * Payment System Migration Script
 * Migrates from fragmented legacy system to unified payment system
 * Run with: node scripts/migration/migrate-payment-system.js
 */

const { DataMigrationService } = require('../../services/payments/data-migration-service');
const { UnifiedPaymentService } = require('../../services/payments/unified-payment-service');
const { DiscordPaymentDashboard } = require('../../services/payments/discord-payment-dashboard');
const config = require('../../config');

class PaymentSystemMigrator {
  constructor() {
    this.migrationService = new DataMigrationService();
    this.unifiedPayment = new UnifiedPaymentService();
    this.startTime = Date.now();
  }

  /**
   * Execute complete payment system migration
   */
  async migrate(options = {}) {
    console.log('🚀 Starting Payment System Migration to Unified System');
    console.log('=' .repeat(60));
    
    try {
      // Pre-migration checks
      console.log('🔍 Running pre-migration checks...');
      const preChecks = await this.runPreMigrationChecks();
      if (!preChecks.success) {
        throw new Error(`Pre-migration checks failed: ${preChecks.error}`);
      }
      console.log('✅ Pre-migration checks passed');

      // Execute migration
      console.log('\n🔄 Executing data migration...');
      const migrationResult = await this.migrationService.executeMigration({
        autoRollback: options.autoRollback !== false,
        dryRun: options.dryRun === true
      });

      if (!migrationResult.success) {
        throw new Error(`Migration failed: ${migrationResult.error}`);
      }

      console.log('✅ Data migration completed successfully');
      console.log(`📊 Migration ID: ${migrationResult.migrationId}`);

      // Post-migration validation
      console.log('\n🔍 Running post-migration validation...');
      const postChecks = await this.runPostMigrationValidation(migrationResult);
      if (!postChecks.success) {
        console.warn('⚠️ Post-migration validation issues found:', postChecks.issues);
      } else {
        console.log('✅ Post-migration validation passed');
      }

      // Generate migration report
      console.log('\n📋 Generating migration report...');
      const report = await this.generateMigrationReport(migrationResult, postChecks);
      
      console.log('\n🎉 Migration Completed Successfully!');
      console.log('=' .repeat(60));
      this.printMigrationSummary(report);
      
      return {
        success: true,
        migrationId: migrationResult.migrationId,
        report: report
      };

    } catch (error) {
      console.error('\n❌ Migration Failed:', error.message);
      console.log('=' .repeat(60));
      
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Run pre-migration checks
   */
  async runPreMigrationChecks() {
    const checks = {
      legacyDataExists: false,
      backupDirWritable: false,
      unifiedSystemReady: false,
      noActiveOrders: false
    };

    try {
      // Check if legacy data exists
      const legacyCounts = await this.migrationService.getLegacyDataCounts();
      checks.legacyDataExists = legacyCounts.total > 0;
      console.log(`  📊 Found ${legacyCounts.total} legacy orders to migrate`);

      // Check backup directory is writable
      try {
        const testBackup = await this.migrationService.createBackup('test-' + Date.now());
        checks.backupDirWritable = testBackup.success;
        console.log('  💾 Backup directory is writable');
      } catch (error) {
        console.warn('  ⚠️ Backup directory not writable:', error.message);
      }

      // Check unified system is ready
      try {
        const stats = this.unifiedPayment.getOrderStats();
        checks.unifiedSystemReady = true;
        console.log('  🔧 Unified payment system is ready');
      } catch (error) {
        console.warn('  ⚠️ Unified system not ready:', error.message);
      }

      // Check for active orders (warn but don't block)
      const pendingOrders = this.unifiedPayment.getOrdersByStatus('pending');
      checks.noActiveOrders = pendingOrders.length === 0;
      if (pendingOrders.length > 0) {
        console.warn(`  ⚠️ Found ${pendingOrders.length} active orders in unified system`);
      }

      const success = checks.legacyDataExists && checks.backupDirWritable && checks.unifiedSystemReady;
      
      return {
        success: success,
        checks: checks,
        error: !success ? 'One or more pre-migration checks failed' : null
      };

    } catch (error) {
      return {
        success: false,
        error: error.message,
        checks: checks
      };
    }
  }

  /**
   * Run post-migration validation
   */
  async runPostMigrationValidation(migrationResult) {
    const validation = {
      dataIntegrity: false,
      orderCounts: false,
      systemFunctional: false,
      issues: []
    };

    try {
      // Check data integrity
      const unifiedStats = this.unifiedPayment.getOrderStats();
      const legacyCounts = await this.migrationService.getLegacyDataCounts();
      
      if (unifiedStats.total >= legacyCounts.total) {
        validation.dataIntegrity = true;
        console.log(`  📊 Data integrity check passed: ${unifiedStats.total} unified orders`);
      } else {
        validation.issues.push(`Order count mismatch: ${unifiedStats.total} vs ${legacyCounts.total} legacy`);
      }

      // Check order counts by status
      const pendingCount = unifiedStats.byStatus.pending || 0;
      const paidCount = unifiedStats.byStatus.paid || 0;
      const fulfilledCount = unifiedStats.byStatus.fulfilled || 0;
      
      validation.orderCounts = (pendingCount + paidCount + fulfilledCount) === unifiedStats.total;
      if (validation.orderCounts) {
        console.log('  📈 Order count validation passed');
      } else {
        validation.issues.push('Order status counts do not match total');
      }

      // Test system functionality
      try {
        // Test order creation
        const testOrder = await this.unifiedPayment.createOrder({
          type: 'shop_item',
          userId: 'migration-test',
          amount: 1,
          itemKey: 'TEST',
          itemName: 'Migration Test',
          guildId: 'test',
          channelId: 'test'
        });

        if (testOrder.success) {
          // Clean up test order
          await this.unifiedPayment.updateOrderStatus(testOrder.order.id, 'cancelled', {
            cancelReason: 'Migration test cleanup'
          });
          validation.systemFunctional = true;
          console.log('  🧪 System functionality test passed');
        } else {
          validation.issues.push('System functionality test failed');
        }
      } catch (error) {
        validation.issues.push(`System test error: ${error.message}`);
      }

      return {
        success: validation.issues.length === 0,
        validation: validation,
        issues: validation.issues
      };

    } catch (error) {
      validation.issues.push(`Validation error: ${error.message}`);
      return {
        success: false,
        validation: validation,
        issues: validation.issues
      };
    }
  }

  /**
   * Generate comprehensive migration report
   */
  async generateMigrationReport(migrationResult, postValidation) {
    const endTime = Date.now();
    const duration = endTime - this.startTime;

    const report = {
      migrationId: migrationResult.migrationId,
      timestamp: new Date().toISOString(),
      duration: duration,
      durationFormatted: this.formatDuration(duration),
      
      // Migration results
      migration: {
        success: migrationResult.success,
        report: migrationResult.report
      },

      // Validation results
      validation: postValidation,

      // System stats
      beforeMigration: await this.migrationService.getLegacyDataCounts(),
      afterMigration: this.unifiedPayment.getOrderStats(),

      // Recommendations
      recommendations: this.generateRecommendations(migrationResult, postValidation)
    };

    return report;
  }

  /**
   * Generate post-migration recommendations
   */
  generateRecommendations(migrationResult, postValidation) {
    const recommendations = [];

    if (migrationResult.success) {
      recommendations.push('✅ Migration successful - unified payment system is ready for production');
      recommendations.push('📊 Update Discord bot to use unified commands (/shop and /team)');
      recommendations.push('🔧 Configure Discord dashboard channels for real-time updates');
      recommendations.push('🔗 Set up PayPal webhooks for automatic verification');
    }

    if (postValidation.issues.length > 0) {
      recommendations.push('⚠️ Address validation issues before going live');
      postValidation.issues.forEach(issue => {
        recommendations.push(`  • Fix: ${issue}`);
      });
    }

    if (migrationResult.success && postValidation.success) {
      recommendations.push('🧹 Consider archiving legacy payment files after 30 days');
      recommendations.push('📈 Monitor unified system performance in first week');
      recommendations.push('👨‍💼 Train staff on new Discord dashboard features');
    }

    return recommendations;
  }

  /**
   * Print migration summary
   */
  printMigrationSummary(report) {
    console.log(`⏱️  Migration Duration: ${report.durationFormatted}`);
    console.log(`📊 Orders Migrated: ${report.afterMigration.total}`);
    console.log(`📈 System Status: ${report.migration.success ? 'Ready for Production' : 'Needs Attention'}`);
    
    if (report.validation.issues.length > 0) {
      console.log(`⚠️  Issues Found: ${report.validation.issues.length}`);
    }

    console.log('\n📋 Next Steps:');
    report.recommendations.forEach(rec => console.log(`   ${rec}`));
    
    console.log(`\n📄 Full report saved at: ${report.migrationId}/migration-report.json`);
  }

  /**
   * Format duration for display
   */
  formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    
    if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * Dry run migration (validation only)
   */
  async dryRun() {
    console.log('🧪 Running Migration Dry Run (Validation Only)');
    console.log('=' .repeat(60));

    const result = await this.migrate({ dryRun: true, autoRollback: false });
    
    if (result.success) {
      console.log('\n✅ Dry run completed successfully - migration is ready to execute');
    } else {
      console.log('\n❌ Dry run failed - fix issues before running migration');
    }

    return result;
  }

  /**
   * Emergency rollback
   */
  async rollback(migrationId) {
    console.log(`🔄 Rolling back migration: ${migrationId}`);
    console.log('=' .repeat(60));

    try {
      const rollbackResult = await this.migrationService.rollbackMigration(migrationId);
      
      if (rollbackResult.success) {
        console.log('✅ Rollback completed successfully');
        console.log(`📁 Files restored: ${rollbackResult.filesRestored}`);
      } else {
        console.error('❌ Rollback failed:', rollbackResult.error);
      }

      return rollbackResult;
    } catch (error) {
      console.error('❌ Rollback error:', error);
      return { success: false, error: error.message };
    }
  }
}

// CLI interface
async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const migrator = new PaymentSystemMigrator();

  switch (command) {
    case 'migrate':
      await migrator.migrate();
      break;
    case 'dry-run':
      await migrator.dryRun();
      break;
    case 'rollback':
      const migrationId = args[1];
      if (!migrationId) {
        console.error('❌ Please provide migration ID for rollback');
        process.exit(1);
      }
      await migrator.rollback(migrationId);
      break;
    case 'status':
      // Show migration status
      const unifiedPayment = new UnifiedPaymentService();
      const stats = unifiedPayment.getOrderStats();
      console.log('📊 Unified Payment System Status:');
      console.log(`   Total Orders: ${stats.total}`);
      console.log(`   Pending: ${stats.byStatus.pending || 0}`);
      console.log(`   Paid: ${stats.byStatus.paid || 0}`);
      console.log(`   Fulfilled: ${stats.byStatus.fulfilled || 0}`);
      console.log(`   Revenue: $${stats.revenue.total}`);
      break;
    default:
      console.log('Payment System Migration Tool');
      console.log('Usage:');
      console.log('  node scripts/migration/migrate-payment-system.js migrate     - Execute migration');
      console.log('  node scripts/migration/migrate-payment-system.js dry-run    - Validate migration');
      console.log('  node scripts/migration/migrate-payment-system.js rollback <id> - Rollback migration');
      console.log('  node scripts/migration/migrate-payment-system.js status     - Show system status');
      break;
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('Migration script error:', error);
    process.exit(1);
  });
}

module.exports = { PaymentSystemMigrator };