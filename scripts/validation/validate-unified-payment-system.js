#!/usr/bin/env node

/**
 * Unified Payment System Validation Script
 * Comprehensive validation and integration testing
 * Run with: node scripts/validation/validate-unified-payment-system.js
 */

const { UnifiedPaymentService } = require('../../services/payments/unified-payment-service');
const { AutoVerificationService } = require('../../services/payments/auto-verification-service');
const { DiscordPaymentDashboard } = require('../../services/payments/discord-payment-dashboard');
const { DataMigrationService } = require('../../services/payments/data-migration-service');

class UnifiedPaymentValidator {
  constructor() {
    this.paymentService = new UnifiedPaymentService();
    this.verificationService = new AutoVerificationService();
    this.migrationService = new DataMigrationService();
    this.testResults = [];
    this.startTime = Date.now();
  }

  /**
   * Execute comprehensive validation suite
   */
  async validate() {
    console.log('🔍 Starting Unified Payment System Validation');
    console.log('=' .repeat(60));
    
    try {
      // Core service tests
      await this.testUnifiedPaymentService();
      await this.testAutoVerificationService();
      await this.testDataMigrationService();
      
      // Integration tests
      await this.testPaymentWorkflow();
      await this.testWebhookIntegration();
      await this.testDiscordIntegration();
      
      // Performance tests
      await this.testPerformance();
      
      // Security tests
      await this.testSecurity();
      
      // Generate validation report
      const report = await this.generateValidationReport();
      this.printResults(report);
      
      return report;
      
    } catch (error) {
      console.error('❌ Validation failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Test UnifiedPaymentService functionality
   */
  async testUnifiedPaymentService() {
    console.log('\n🔧 Testing UnifiedPaymentService...');
    
    const tests = [
      {
        name: 'Create Team Claim Order',
        test: async () => {
          const result = await this.paymentService.createOrder({
            type: 'team_claim',
            userId: 'test-user-1',
            amount: 50,
            itemKey: 'TEAM_CLAIM',
            itemName: 'Cowboys Team Claim',
            teamKey: 'Cowboys',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          return {
            success: result.success && result.order.paymentCode.match(/^COW-TEAM_CLA-\d{4}$/),
            data: result
          };
        }
      },
      {
        name: 'Create Shop Item Order',
        test: async () => {
          const result = await this.paymentService.createOrder({
            type: 'shop_item',
            userId: 'test-user-2',
            amount: 25,
            itemKey: 'QB_90_XF',
            itemName: 'QB 90 XF Upgrade',
            playerName: 'Tom Brady',
            teamKey: 'Patriots',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          return {
            success: result.success && result.order.playerName === 'Tom Brady',
            data: result
          };
        }
      },
      {
        name: 'Process Payment Confirmation',
        test: async () => {
          // Create order first
          const orderResult = await this.paymentService.createOrder({
            type: 'shop_item',
            userId: 'test-user-3',
            amount: 15,
            itemKey: 'AGE_MINUS_1',
            teamKey: 'Seahawks',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          if (!orderResult.success) return { success: false, error: 'Failed to create order' };
          
          // Confirm payment
          const confirmResult = await this.paymentService.confirmPayment(orderResult.order.id, {
            transactionId: 'TEST_TX_123',
            confirmedBy: 'validation-script'
          });
          
          return {
            success: confirmResult.success && confirmResult.order.status === 'paid',
            data: confirmResult
          };
        }
      },
      {
        name: 'Fulfill Order',
        test: async () => {
          // Create and confirm order
          const orderResult = await this.paymentService.createOrder({
            type: 'team_claim',
            userId: 'test-user-4',
            amount: 40,
            itemKey: 'TEAM_CLAIM',
            teamKey: 'Dolphins',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          if (!orderResult.success) return { success: false };
          
          await this.paymentService.confirmPayment(orderResult.order.id, {
            confirmedBy: 'validation-script'
          });
          
          const fulfillResult = await this.paymentService.fulfillOrder(orderResult.order.id, {
            fulfilledBy: 'validation-script'
          });
          
          return {
            success: fulfillResult.success && fulfillResult.order.status === 'fulfilled',
            data: fulfillResult
          };
        }
      },
      {
        name: 'Order Statistics',
        test: async () => {
          const stats = this.paymentService.getOrderStats();
          return {
            success: stats.total > 0 && typeof stats.revenue.total === 'number',
            data: stats
          };
        }
      }
    ];
    
    for (const test of tests) {
      await this.runTest('UnifiedPaymentService', test.name, test.test);
    }
  }

  /**
   * Test AutoVerificationService functionality
   */
  async testAutoVerificationService() {
    console.log('\n🤖 Testing AutoVerificationService...');
    
    const tests = [
      {
        name: 'PayPal Webhook Processing',
        test: async () => {
          // Create order to match webhook
          const orderResult = await this.paymentService.createOrder({
            type: 'shop_item',
            userId: 'webhook-test',
            amount: 30,
            itemKey: 'XF_95',
            teamKey: 'Bills',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          if (!orderResult.success) return { success: false };
          
          const webhookData = {
            event_type: 'PAYMENT.CAPTURE.COMPLETED',
            resource: {
              id: 'PAYPAL_TEST_TX',
              amount: { value: '30.00', currency_code: 'USD' },
              custom_id: orderResult.order.paymentCode
            }
          };
          
          const result = await this.verificationService.processPayPalWebhook(webhookData);
          return {
            success: result.success && result.processed === 1,
            data: result
          };
        }
      },
      {
        name: 'Manual Payment Verification',
        test: async () => {
          const orderResult = await this.paymentService.createOrder({
            type: 'team_claim',
            userId: 'manual-test',
            amount: 45,
            itemKey: 'TEAM_CLAIM',
            teamKey: 'Jets',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          if (!orderResult.success) return { success: false };
          
          const verificationData = {
            paymentCode: orderResult.order.paymentCode,
            amount: 45,
            method: 'zelle',
            reference: 'ZELLE_TEST_123',
            verifiedBy: 'validation-script'
          };
          
          const result = await this.verificationService.processManualPaymentVerification(verificationData);
          return {
            success: result.success && result.processed === 1,
            data: result
          };
        }
      },
      {
        name: 'Payment Code Extraction',
        test: async () => {
          const testCases = [
            { custom_id: 'BUF-QB_90_XF-1234', expected: 'BUF-QB_90_XF-1234' },
            { invoice_id: 'MIA-XF_95-5678', expected: 'MIA-XF_95-5678' },
            { purchase_units: [{ reference_id: 'NYJ-TEAM_CLA-9999' }], expected: 'NYJ-TEAM_CLA-9999' }
          ];
          
          let allPassed = true;
          for (const testCase of testCases) {
            const extracted = this.verificationService.extractPaymentCode(testCase);
            if (extracted !== testCase.expected) {
              allPassed = false;
              break;
            }
          }
          
          return {
            success: allPassed,
            data: { testCases: testCases.length, passed: allPassed }
          };
        }
      },
      {
        name: 'Amount Verification',
        test: async () => {
          const tests = [
            { expected: 25.00, actual: 25.00, shouldPass: true },
            { expected: 25.00, actual: 24.99, shouldPass: true }, // Within tolerance
            { expected: 25.00, actual: 24.95, shouldPass: false } // Outside tolerance
          ];
          
          let allCorrect = true;
          for (const test of tests) {
            const result = this.verificationService.verifyAmountMatch(test.expected, test.actual);
            if (result.valid !== test.shouldPass) {
              allCorrect = false;
              break;
            }
          }
          
          return {
            success: allCorrect,
            data: { tests: tests.length }
          };
        }
      }
    ];
    
    for (const test of tests) {
      await this.runTest('AutoVerificationService', test.name, test.test);
    }
  }

  /**
   * Test DataMigrationService functionality
   */
  async testDataMigrationService() {
    console.log('\n📦 Testing DataMigrationService...');
    
    const tests = [
      {
        name: 'Legacy Status Mapping',
        test: async () => {
          const mappings = [
            { legacy: 'PENDING', expected: 'pending' },
            { legacy: 'VERIFIED', expected: 'paid' },
            { legacy: 'FULFILLED', expected: 'fulfilled' },
            { legacy: 'EXPIRED', expected: 'expired' }
          ];
          
          let allCorrect = true;
          for (const mapping of mappings) {
            const result = this.migrationService.mapLegacyStatus(mapping.legacy);
            if (result !== mapping.expected) {
              allCorrect = false;
              break;
            }
          }
          
          return {
            success: allCorrect,
            data: mappings
          };
        }
      },
      {
        name: 'Payment Code Generation',
        test: async () => {
          const testOrder = {
            teamKey: 'Cowboys',
            itemKey: 'QB_90_XF'
          };
          
          const paymentCode = this.migrationService.generatePaymentCodeFromLegacy(testOrder);
          const isValid = /^COW-QB_90_XF-\d{4}$/.test(paymentCode);
          
          return {
            success: isValid,
            data: { paymentCode, pattern: 'COW-QB_90_XF-XXXX' }
          };
        }
      },
      {
        name: 'Order Transformation',
        test: async () => {
          const legacyOrder = {
            id: 'test-legacy-123',
            type: 'team_claim',
            status: 'PENDING_PAYMENT',
            userId: 'user123',
            amount: 50,
            teamName: 'Cowboys',
            teamKey: 'Cowboys',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            metadata: { guildId: 'test', channelId: 'test' }
          };
          
          const transformed = this.migrationService.transformPendingOrder(legacyOrder);
          
          return {
            success: transformed && 
                    transformed.id === 'test-legacy-123' &&
                    transformed.status === 'pending' &&
                    transformed.metadata.migratedFrom === 'pending-orders',
            data: transformed
          };
        }
      }
    ];
    
    for (const test of tests) {
      await this.runTest('DataMigrationService', test.name, test.test);
    }
  }

  /**
   * Test complete payment workflow
   */
  async testPaymentWorkflow() {
    console.log('\n🔄 Testing Complete Payment Workflow...');
    
    const test = {
      name: 'End-to-End Payment Flow',
      test: async () => {
        // 1. Create order
        const orderResult = await this.paymentService.createOrder({
          type: 'shop_item',
          userId: 'workflow-test',
          amount: 35,
          itemKey: 'SS_85',
          playerName: 'Josh Allen',
          teamKey: 'Bills',
          guildId: 'test-guild',
          channelId: 'test-channel'
        });
        
        if (!orderResult.success) return { success: false, stage: 'order_creation' };
        
        // 2. Verify order is pending
        let order = this.paymentService.getOrderById(orderResult.order.id);
        if (order.status !== 'pending') return { success: false, stage: 'pending_verification' };
        
        // 3. Confirm payment
        const confirmResult = await this.paymentService.confirmPayment(order.id, {
          transactionId: 'WORKFLOW_TEST_TX',
          confirmedBy: 'validation-workflow'
        });
        
        if (!confirmResult.success) return { success: false, stage: 'payment_confirmation' };
        
        // 4. Verify order is paid
        order = this.paymentService.getOrderById(order.id);
        if (order.status !== 'paid') return { success: false, stage: 'paid_verification' };
        
        // 5. Fulfill order
        const fulfillResult = await this.paymentService.fulfillOrder(order.id, {
          fulfilledBy: 'validation-workflow',
          method: 'automatic'
        });
        
        if (!fulfillResult.success) return { success: false, stage: 'fulfillment' };
        
        // 6. Verify order is fulfilled
        order = this.paymentService.getOrderById(order.id);
        if (order.status !== 'fulfilled') return { success: false, stage: 'fulfilled_verification' };
        
        // 7. Check audit trail
        const hasCompleteHistory = order.history.length >= 3 && // created, paid, fulfilled
          order.history.some(h => h.action === 'created') &&
          order.history.some(h => h.action === 'statusChanged' && h.data.to === 'paid') &&
          order.history.some(h => h.action === 'statusChanged' && h.data.to === 'fulfilled');
        
        return {
          success: hasCompleteHistory,
          data: {
            orderId: order.id,
            finalStatus: order.status,
            historyEntries: order.history.length,
            playerName: order.playerName
          }
        };
      }
    };
    
    await this.runTest('PaymentWorkflow', test.name, test.test);
  }

  /**
   * Test webhook integration
   */
  async testWebhookIntegration() {
    console.log('\n🎣 Testing Webhook Integration...');
    
    const test = {
      name: 'PayPal Webhook to Fulfillment',
      test: async () => {
        // Create order for webhook processing
        const orderResult = await this.paymentService.createOrder({
          type: 'team_claim',
          userId: 'webhook-integration',
          amount: 55,
          itemKey: 'TEAM_CLAIM',
          teamKey: 'Packers',
          guildId: 'test-guild',
          channelId: 'test-channel'
        });
        
        if (!orderResult.success) return { success: false, stage: 'order_creation' };
        
        // Simulate PayPal webhook with auto-fulfillment enabled
        const webhookData = {
          event_type: 'PAYMENT.CAPTURE.COMPLETED',
          resource: {
            id: 'PAYPAL_INTEGRATION_TX',
            amount: { value: '55.00', currency_code: 'USD' },
            custom_id: orderResult.order.paymentCode
          }
        };
        
        const webhookResult = await this.verificationService.processPayPalWebhook(webhookData);
        if (!webhookResult.success) return { success: false, stage: 'webhook_processing' };
        
        // Check if order was automatically fulfilled
        const order = this.paymentService.getOrderById(orderResult.order.id);
        
        return {
          success: order.status === 'fulfilled',
          data: {
            orderId: order.id,
            status: order.status,
            webhookProcessed: webhookResult.processed
          }
        };
      }
    };
    
    await this.runTest('WebhookIntegration', test.name, test.test);
  }

  /**
   * Test Discord integration (mock)
   */
  async testDiscordIntegration() {
    console.log('\n💬 Testing Discord Integration (Mock)...');
    
    const test = {
      name: 'Dashboard Event Handling',
      test: async () => {
        // Mock Discord client
        const mockClient = {
          channels: {
            fetch: async (channelId) => ({
              send: async (data) => ({ id: 'mock-message-id' })
            })
          },
          guilds: {
            cache: {
              first: () => ({
                channels: {
                  cache: {
                    find: (fn) => ({ send: async (data) => ({ id: 'mock-message-id' }) })
                  }
                }
              })
            }
          }
        };
        
        const dashboard = new DiscordPaymentDashboard(mockClient);
        
        // Create order to trigger events
        const orderResult = await this.paymentService.createOrder({
          type: 'shop_item',
          userId: 'discord-test',
          amount: 20,
          itemKey: 'NP',
          teamKey: 'Steelers',
          guildId: 'test-guild',
          channelId: 'test-channel'
        });
        
        if (!orderResult.success) return { success: false, stage: 'order_creation' };
        
        // Test embed generation
        const newOrderEmbed = dashboard.createNewOrderEmbed(orderResult.order);
        const hasRequiredFields = newOrderEmbed.data.fields.some(f => f.name.includes('User')) &&
                                  newOrderEmbed.data.fields.some(f => f.name.includes('Amount'));
        
        return {
          success: hasRequiredFields && newOrderEmbed.data.title.includes('New Payment Order'),
          data: {
            embedTitle: newOrderEmbed.data.title,
            fieldsCount: newOrderEmbed.data.fields.length
          }
        };
      }
    };
    
    await this.runTest('DiscordIntegration', test.name, test.test);
  }

  /**
   * Test system performance
   */
  async testPerformance() {
    console.log('\n⚡ Testing Performance...');
    
    const test = {
      name: 'Bulk Order Processing',
      test: async () => {
        const startTime = Date.now();
        const orderCount = 50;
        const results = [];
        
        // Create multiple orders concurrently
        const orderPromises = [];
        for (let i = 0; i < orderCount; i++) {
          orderPromises.push(this.paymentService.createOrder({
            type: 'shop_item',
            userId: `perf-test-${i}`,
            amount: 10 + (i % 20),
            itemKey: 'SPEED_PLUS3',
            teamKey: 'Ravens',
            guildId: 'test-guild',
            channelId: 'test-channel'
          }));
        }
        
        const orderResults = await Promise.all(orderPromises);
        const successCount = orderResults.filter(r => r.success).length;
        
        const endTime = Date.now();
        const duration = endTime - startTime;
        const ordersPerSecond = (successCount / duration) * 1000;
        
        // Performance benchmarks
        const performancePass = duration < 5000 && // Less than 5 seconds
                               ordersPerSecond > 10 && // At least 10 orders per second
                               successCount === orderCount; // All orders successful
        
        return {
          success: performancePass,
          data: {
            orderCount: successCount,
            duration: duration,
            ordersPerSecond: Math.round(ordersPerSecond * 100) / 100
          }
        };
      }
    };
    
    await this.runTest('Performance', test.name, test.test);
  }

  /**
   * Test security features
   */
  async testSecurity() {
    console.log('\n🔒 Testing Security Features...');
    
    const tests = [
      {
        name: 'Input Validation',
        test: async () => {
          const invalidInputs = [
            { userId: null, amount: 50 }, // Null user
            { userId: 'user', amount: -10 }, // Negative amount
            { userId: 'user', amount: 0 }, // Zero amount
            { userId: '', amount: 50 } // Empty user
          ];
          
          let allRejected = true;
          for (const input of invalidInputs) {
            const result = await this.paymentService.createOrder({
              type: 'shop_item',
              ...input,
              itemKey: 'TEST',
              guildId: 'test',
              channelId: 'test'
            });
            
            if (result.success) {
              allRejected = false;
              break;
            }
          }
          
          return {
            success: allRejected,
            data: { testCases: invalidInputs.length }
          };
        }
      },
      {
        name: 'Payment Code Uniqueness',
        test: async () => {
          const codes = new Set();
          const testCount = 100;
          
          for (let i = 0; i < testCount; i++) {
            const orderResult = await this.paymentService.createOrder({
              type: 'team_claim',
              userId: `security-test-${i}`,
              amount: 25,
              itemKey: 'TEAM_CLAIM',
              teamKey: 'Titans',
              guildId: 'test-guild',
              channelId: 'test-channel'
            });
            
            if (orderResult.success) {
              codes.add(orderResult.order.paymentCode);
            }
          }
          
          return {
            success: codes.size === testCount,
            data: { uniqueCodes: codes.size, totalGenerated: testCount }
          };
        }
      },
      {
        name: 'Order Access Control',
        test: async () => {
          // Create order with user1
          const orderResult = await this.paymentService.createOrder({
            type: 'shop_item',
            userId: 'security-user-1',
            amount: 30,
            itemKey: 'XF_95',
            teamKey: 'Chiefs',
            guildId: 'test-guild',
            channelId: 'test-channel'
          });
          
          if (!orderResult.success) return { success: false };
          
          // Attempt to access order details - this should be handled by command layer
          // For now, just verify order belongs to correct user
          const order = this.paymentService.getOrderById(orderResult.order.id);
          
          return {
            success: order.userId === 'security-user-1',
            data: { orderId: order.id, userId: order.userId }
          };
        }
      }
    ];
    
    for (const test of tests) {
      await this.runTest('Security', test.name, test.test);
    }
  }

  /**
   * Run individual test and record results
   */
  async runTest(category, name, testFunction) {
    const startTime = Date.now();
    
    try {
      const result = await testFunction();
      const duration = Date.now() - startTime;
      
      const testResult = {
        category,
        name,
        success: result.success,
        duration,
        data: result.data,
        error: result.error || null
      };
      
      this.testResults.push(testResult);
      
      const status = result.success ? '✅' : '❌';
      const durationText = duration > 1000 ? `${Math.round(duration/100)/10}s` : `${duration}ms`;
      console.log(`  ${status} ${name} (${durationText})`);
      
      if (!result.success && result.error) {
        console.log(`      Error: ${result.error}`);
      }
      
    } catch (error) {
      const duration = Date.now() - startTime;
      
      this.testResults.push({
        category,
        name,
        success: false,
        duration,
        error: error.message,
        data: null
      });
      
      console.log(`  ❌ ${name} (${duration}ms)`);
      console.log(`      Error: ${error.message}`);
    }
  }

  /**
   * Generate comprehensive validation report
   */
  async generateValidationReport() {
    const endTime = Date.now();
    const totalDuration = endTime - this.startTime;
    
    const stats = {
      total: this.testResults.length,
      passed: this.testResults.filter(r => r.success).length,
      failed: this.testResults.filter(r => !r.success).length,
      categories: {}
    };
    
    // Group by category
    this.testResults.forEach(result => {
      if (!stats.categories[result.category]) {
        stats.categories[result.category] = { total: 0, passed: 0, failed: 0 };
      }
      stats.categories[result.category].total++;
      if (result.success) {
        stats.categories[result.category].passed++;
      } else {
        stats.categories[result.category].failed++;
      }
    });
    
    const systemStats = this.paymentService.getOrderStats();
    
    return {
      timestamp: new Date().toISOString(),
      duration: totalDuration,
      stats,
      systemStats,
      testResults: this.testResults,
      recommendations: this.generateRecommendations(stats),
      success: stats.failed === 0
    };
  }

  /**
   * Generate recommendations based on test results
   */
  generateRecommendations(stats) {
    const recommendations = [];
    
    if (stats.passed === stats.total) {
      recommendations.push('✅ All tests passed - unified payment system is ready for deployment');
      recommendations.push('📊 Consider deploying to staging environment for user acceptance testing');
      recommendations.push('🔧 Set up monitoring and alerting for production deployment');
    } else {
      recommendations.push(`⚠️ ${stats.failed} test(s) failed - address issues before deployment`);
      
      // Category-specific recommendations
      Object.entries(stats.categories).forEach(([category, categoryStats]) => {
        if (categoryStats.failed > 0) {
          recommendations.push(`  • Fix ${categoryStats.failed} failing test(s) in ${category}`);
        }
      });
    }
    
    // Performance recommendations
    const performanceTest = this.testResults.find(r => r.category === 'Performance');
    if (performanceTest && performanceTest.success) {
      recommendations.push('⚡ Performance tests passed - system ready for production load');
    } else if (performanceTest) {
      recommendations.push('🐌 Performance optimization needed before production deployment');
    }
    
    // Security recommendations
    const securityTests = this.testResults.filter(r => r.category === 'Security');
    const securityPassed = securityTests.filter(r => r.success).length;
    if (securityPassed === securityTests.length) {
      recommendations.push('🔒 Security validation passed - system meets security requirements');
    } else {
      recommendations.push('🚨 Security issues detected - must be resolved before deployment');
    }
    
    return recommendations;
  }

  /**
   * Print validation results
   */
  printResults(report) {
    console.log('\n📋 Validation Results');
    console.log('=' .repeat(60));
    console.log(`⏱️  Total Duration: ${Math.round(report.duration/100)/10}s`);
    console.log(`📊 Tests: ${report.stats.passed}/${report.stats.total} passed (${Math.round((report.stats.passed/report.stats.total)*100)}%)`);
    
    if (report.stats.failed > 0) {
      console.log(`❌ Failed Tests: ${report.stats.failed}`);
    }
    
    console.log('\n📈 Category Breakdown:');
    Object.entries(report.stats.categories).forEach(([category, stats]) => {
      const percentage = Math.round((stats.passed/stats.total)*100);
      const status = stats.passed === stats.total ? '✅' : '⚠️';
      console.log(`  ${status} ${category}: ${stats.passed}/${stats.total} (${percentage}%)`);
    });
    
    console.log('\n🔧 System Statistics:');
    console.log(`  Orders Created: ${report.systemStats.total}`);
    console.log(`  Orders by Status: Pending(${report.systemStats.byStatus.pending || 0}), Paid(${report.systemStats.byStatus.paid || 0}), Fulfilled(${report.systemStats.byStatus.fulfilled || 0})`);
    console.log(`  Total Revenue: $${report.systemStats.revenue.total}`);
    
    console.log('\n📋 Recommendations:');
    report.recommendations.forEach(rec => console.log(`   ${rec}`));
    
    console.log('\n' + '=' .repeat(60));
    console.log(report.success ? '✅ VALIDATION PASSED - System Ready' : '❌ VALIDATION FAILED - Issues Need Resolution');
  }
}

// CLI interface
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'validate';
  
  const validator = new UnifiedPaymentValidator();
  
  switch (command) {
    case 'validate':
      await validator.validate();
      break;
    case 'performance':
      await validator.testPerformance();
      break;
    case 'security':
      await validator.testSecurity();
      break;
    default:
      console.log('Unified Payment System Validation Tool');
      console.log('Usage:');
      console.log('  node scripts/validation/validate-unified-payment-system.js validate     - Run all tests');
      console.log('  node scripts/validation/validate-unified-payment-system.js performance  - Run performance tests');
      console.log('  node scripts/validation/validate-unified-payment-system.js security     - Run security tests');
      break;
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('Validation script error:', error);
    process.exit(1);
  });
}

module.exports = { UnifiedPaymentValidator };