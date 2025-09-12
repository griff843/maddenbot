#!/usr/bin/env node

/**
 * Unified Payment System Validation Script - SPARC Implementation
 * 
 * Comprehensive validation and testing of the unified payment system:
 * - System component validation
 * - Integration testing
 * - Performance benchmarking
 * - Data integrity verification
 * - Deployment readiness assessment
 * 
 * Usage:
 *   node scripts/validate-unified-system.js [options]
 * 
 * Options:
 *   --component <name>    Validate specific component only
 *   --performance         Run performance benchmarks
 *   --integration         Run integration tests
 *   --full               Run complete validation suite
 *   --fix                 Attempt to fix detected issues
 *   --report             Generate detailed validation report
 * 
 * @author SPARC Agent Swarm
 */

const fs = require('fs').promises;
const path = require('path');
const { program } = require('commander');
const chalk = require('chalk');

// Import services for validation
const { UnifiedPaymentService, PAYMENT_STATUS, PAYMENT_METHODS, ORDER_TYPES } = require('../services/payments/unified-payment-service');
const WebhookAutoVerificationService = require('../services/payments/webhook-auto-verification');
const DataMigrationService = require('../services/payments/data-migration-service');
const PaymentIntegrationManager = require('../services/payments/integration-manager');
const config = require('../config');

class UnifiedSystemValidator {
  constructor(options = {}) {
    this.options = {
      component: options.component || null,
      performance: options.performance || false,
      integration: options.integration || false,
      full: options.full || false,
      fix: options.fix || false,
      report: options.report || true
    };
    
    this.results = {
      overall: 'unknown',
      components: {},
      performance: {},
      integration: {},
      issues: [],
      recommendations: [],
      timestamp: new Date().toISOString()
    };
    
    this.startTime = Date.now();
  }

  /**
   * Execute validation suite
   */
  async execute() {
    console.log(chalk.cyan.bold('\n🔍 UNIFIED PAYMENT SYSTEM VALIDATION'));
    console.log(chalk.cyan('======================================\n'));
    
    try {
      // Component validation
      if (!this.options.component || this.options.full) {
        await this.validateAllComponents();
      } else {
        await this.validateSpecificComponent(this.options.component);
      }
      
      // Performance testing
      if (this.options.performance || this.options.full) {
        await this.runPerformanceTests();
      }
      
      // Integration testing
      if (this.options.integration || this.options.full) {
        await this.runIntegrationTests();
      }
      
      // Data integrity checks
      if (this.options.full) {
        await this.validateDataIntegrity();
      }
      
      // Generate final assessment
      this.generateFinalAssessment();
      
      // Generate report
      if (this.options.report) {
        await this.generateValidationReport();
      }
      
      // Display results
      this.displayResults();
      
      // Return exit code based on results
      return this.results.overall === 'pass' ? 0 : 1;
      
    } catch (error) {
      console.error(chalk.red.bold('\n💥 VALIDATION FAILED'));
      console.error(chalk.red('===================='));
      console.error(`Error: ${error.message}`);
      
      if (error.stack) {
        console.error('\nStack trace:');
        console.error(error.stack);
      }
      
      return 1;
    }
  }

  /**
   * Validate all system components
   */
  async validateAllComponents() {
    console.log(chalk.blue('🔧 Validating system components...\n'));
    
    const components = [
      'unifiedPaymentService',
      'webhookAutoVerification',
      'dataMigrationService',
      'integrationManager',
      'discordCommands',
      'fileStructure'
    ];
    
    for (const component of components) {
      await this.validateComponent(component);
    }
  }

  /**
   * Validate specific component
   */
  async validateSpecificComponent(componentName) {
    console.log(chalk.blue(`🔧 Validating component: ${componentName}\n`));
    await this.validateComponent(componentName);
  }

  /**
   * Validate individual component
   */
  async validateComponent(componentName) {
    const startTime = Date.now();
    
    try {
      switch (componentName) {
        case 'unifiedPaymentService':
          await this.validateUnifiedPaymentService();
          break;
        case 'webhookAutoVerification':
          await this.validateWebhookAutoVerification();
          break;
        case 'dataMigrationService':
          await this.validateDataMigrationService();
          break;
        case 'integrationManager':
          await this.validateIntegrationManager();
          break;
        case 'discordCommands':
          await this.validateDiscordCommands();
          break;
        case 'fileStructure':
          await this.validateFileStructure();
          break;
        default:
          throw new Error(`Unknown component: ${componentName}`);
      }
      
      const duration = Date.now() - startTime;
      this.results.components[componentName] = {
        status: 'pass',
        duration: duration,
        issues: []
      };
      
      console.log(chalk.green(`✅ ${componentName}: PASS (${duration}ms)`));
      
    } catch (error) {
      const duration = Date.now() - startTime;
      this.results.components[componentName] = {
        status: 'fail',
        duration: duration,
        error: error.message,
        issues: [error.message]
      };
      
      console.log(chalk.red(`❌ ${componentName}: FAIL (${duration}ms)`));
      console.log(chalk.red(`   Error: ${error.message}`));
      
      this.results.issues.push({
        component: componentName,
        error: error.message,
        severity: 'high'
      });
    }
  }

  /**
   * Validate Unified Payment Service
   */
  async validateUnifiedPaymentService() {
    const service = new UnifiedPaymentService();
    
    // Test service instantiation
    if (!service) {
      throw new Error('Service failed to instantiate');
    }
    
    // Test order creation
    const testOrder = await service.createOrder({
      type: ORDER_TYPES.TEAM_CLAIM,
      userId: 'validation-test-user',
      teamId: 'TEST_TEAM',
      itemKey: 'VALIDATION_TEST',
      amount: 1.00,
      paymentMethod: PAYMENT_METHODS.PAYPAL
    });
    
    if (!testOrder || !testOrder.id || !testOrder.paymentCode) {
      throw new Error('Order creation failed');
    }
    
    // Test order retrieval
    const retrievedOrder = await service.getOrder(testOrder.id);
    if (!retrievedOrder || retrievedOrder.id !== testOrder.id) {
      throw new Error('Order retrieval failed');
    }
    
    // Test status update
    const updatedOrder = await service.updateOrderStatus(testOrder.id, PAYMENT_STATUS.PROCESSING, {
      autoVerified: true,
      verificationMethod: 'validation_test'
    });
    
    if (updatedOrder.status !== PAYMENT_STATUS.PROCESSING) {
      throw new Error('Order status update failed');
    }
    
    // Test statistics
    const stats = await service.getStats();
    if (!stats || typeof stats.total !== 'number') {
      throw new Error('Statistics generation failed');
    }
    
    // Cleanup test order
    const orders = await service.getOrders();
    const cleanedOrders = orders.filter(o => o.id !== testOrder.id);
    await service.saveOrders(cleanedOrders);
  }

  /**
   * Validate Webhook Auto Verification Service
   */
  async validateWebhookAutoVerification() {
    const service = new WebhookAutoVerificationService();
    
    // Test service instantiation
    if (!service) {
      throw new Error('Webhook service failed to instantiate');
    }
    
    // Test payment code extraction
    const testMemo = 'Payment for DAL-QB90XF-1234 team upgrade';
    const extractedCode = service.extractPaymentCode(testMemo, PAYMENT_METHODS.ZELLE);
    
    if (!extractedCode || !extractedCode.includes('DAL-QB90XF-1234')) {
      throw new Error('Payment code extraction failed');
    }
    
    // Test statistics
    const stats = service.getVerificationStats();
    if (!stats || typeof stats.totalVerifications !== 'number') {
      throw new Error('Webhook statistics generation failed');
    }
    
    // Test PayPal order ID extraction
    const mockOrder = {
      paymentCode: 'PAY-12345',
      verification: { webhookData: { paypalOrderId: 'ORDER-67890' } }
    };
    
    const extractedId = service.extractPayPalOrderId(mockOrder);
    if (!extractedId) {
      throw new Error('PayPal order ID extraction failed');
    }
  }

  /**
   * Validate Data Migration Service
   */
  async validateDataMigrationService() {
    const service = new DataMigrationService();
    
    // Test service instantiation
    if (!service) {
      throw new Error('Migration service failed to instantiate');
    }
    
    // Test status mapping
    const legacyStatuses = ['PENDING_PAYMENT', 'VERIFIED', 'CANCELED'];
    legacyStatuses.forEach(status => {
      const mapped = service.mapLegacyStatus(status);
      if (!Object.values(PAYMENT_STATUS).includes(mapped)) {
        throw new Error(`Invalid status mapping for: ${status}`);
      }
    });
    
    // Test payment method mapping
    const legacyMethods = ['zelle', 'cashapp', 'chime'];
    legacyMethods.forEach(method => {
      const mapped = service.mapManualPaymentMethod(method);
      if (!Object.values(PAYMENT_METHODS).includes(mapped)) {
        throw new Error(`Invalid method mapping for: ${method}`);
      }
    });
    
    // Test validation functions with mock data
    const mockSourceData = {
      orders: [
        {
          id: 'test-order-1',
          userId: 'user123',
          amount: 25,
          createdAt: new Date().toISOString()
        }
      ],
      pendingOrders: [],
      manualOrders: []
    };
    
    const validation = await service.validateSourceData(mockSourceData);
    if (!validation || typeof validation.valid !== 'boolean') {
      throw new Error('Source data validation failed');
    }
  }

  /**
   * Validate Integration Manager
   */
  async validateIntegrationManager() {
    // Create mock Discord client for testing
    const mockClient = {
      isReady: () => true,
      on: () => {},
      guilds: { cache: { size: 1 } }
    };
    
    const manager = new PaymentIntegrationManager(mockClient);
    
    // Test manager instantiation
    if (!manager) {
      throw new Error('Integration manager failed to instantiate');
    }
    
    // Test status retrieval
    const status = manager.getStatus();
    if (!status || typeof status.initialized !== 'boolean') {
      throw new Error('Status retrieval failed');
    }
    
    // Test webhook processors
    const processors = manager.getWebhookProcessors();
    if (!processors || !processors.paypalWebhook || !processors.manualVerification) {
      throw new Error('Webhook processors not properly configured');
    }
  }

  /**
   * Validate Discord Commands
   */
  async validateDiscordCommands() {
    const commandPath = path.join(__dirname, '..', 'commands', 'unified-payment-commands.js');
    
    // Check if command file exists
    try {
      await fs.access(commandPath);
    } catch (error) {
      throw new Error('Unified payment commands file not found');
    }
    
    // Import and validate command structure
    const command = require(commandPath);
    
    if (!command.data || !command.execute) {
      throw new Error('Command structure invalid');
    }
    
    // Validate subcommands
    const expectedSubcommands = ['status', 'create', 'verify', 'dashboard', 'stats', 'migrate'];
    const actualSubcommands = command.data.options
      .filter(option => option.type === 1) // SUB_COMMAND type
      .map(option => option.name);
    
    const missingSubcommands = expectedSubcommands.filter(cmd => 
      !actualSubcommands.includes(cmd)
    );
    
    if (missingSubcommands.length > 0) {
      throw new Error(`Missing subcommands: ${missingSubcommands.join(', ')}`);
    }
  }

  /**
   * Validate File Structure
   */
  async validateFileStructure() {
    const requiredFiles = [
      'services/payments/unified-payment-service.js',
      'services/payments/discord-payment-dashboard.js',
      'services/payments/webhook-auto-verification.js',
      'services/payments/data-migration-service.js',
      'services/payments/integration-manager.js',
      'commands/unified-payment-commands.js',
      'tests/unified-payment-system.test.js',
      'scripts/execute-payment-migration.js',
      'scripts/validate-unified-system.js',
      'docs/UNIFIED_PAYMENT_SYSTEM_DESIGN.md'
    ];
    
    const missingFiles = [];
    
    for (const file of requiredFiles) {
      const filePath = path.join(__dirname, '..', file);
      try {
        await fs.access(filePath);
      } catch (error) {
        missingFiles.push(file);
      }
    }
    
    if (missingFiles.length > 0) {
      throw new Error(`Missing required files: ${missingFiles.join(', ')}`);
    }
    
    // Check storage directory
    const storageDir = path.join(__dirname, '..', 'storage');
    try {
      await fs.access(storageDir);
    } catch (error) {
      throw new Error('Storage directory not accessible');
    }
  }

  /**
   * Run performance tests
   */
  async runPerformanceTests() {
    console.log(chalk.blue('\n⚡ Running performance tests...\n'));
    
    const service = new UnifiedPaymentService();
    
    // Test order creation performance
    const createStartTime = Date.now();
    const orders = [];
    
    for (let i = 0; i < 100; i++) {
      const order = await service.createOrder({
        type: ORDER_TYPES.TEAM_CLAIM,
        userId: `perf-test-user-${i}`,
        teamId: 'PERF_TEST',
        itemKey: 'PERF_TEST_ITEM',
        amount: 25.00,
        paymentMethod: PAYMENT_METHODS.PAYPAL
      });
      orders.push(order);
    }
    
    const createDuration = Date.now() - createStartTime;
    const createRate = (100 / createDuration * 1000).toFixed(2);
    
    // Test retrieval performance
    const retrievalStartTime = Date.now();
    const allOrders = await service.getOrders();
    const retrievalDuration = Date.now() - retrievalStartTime;
    
    // Test statistics performance
    const statsStartTime = Date.now();
    const stats = await service.getStats();
    const statsDuration = Date.now() - statsStartTime;
    
    // Cleanup performance test orders
    const cleanedOrders = allOrders.filter(o => !o.userId.startsWith('perf-test-user-'));
    await service.saveOrders(cleanedOrders);
    
    this.results.performance = {
      orderCreation: {
        orders: 100,
        duration: createDuration,
        rate: `${createRate} orders/sec`
      },
      orderRetrieval: {
        orders: allOrders.length,
        duration: retrievalDuration,
        rate: `${(allOrders.length / retrievalDuration * 1000).toFixed(2)} orders/sec`
      },
      statisticsGeneration: {
        duration: statsDuration,
        acceptable: statsDuration < 1000
      }
    };
    
    console.log(chalk.green(`✅ Order Creation: ${orders.length} orders in ${createDuration}ms (${createRate} orders/sec)`));
    console.log(chalk.green(`✅ Order Retrieval: ${allOrders.length} orders in ${retrievalDuration}ms`));
    console.log(chalk.green(`✅ Statistics Generation: ${statsDuration}ms`));
    
    // Performance thresholds
    if (createDuration > 10000) { // 10 seconds for 100 orders
      this.results.issues.push({
        component: 'performance',
        error: 'Order creation performance below threshold',
        severity: 'medium'
      });
    }
    
    if (retrievalDuration > 5000) { // 5 seconds for retrieval
      this.results.issues.push({
        component: 'performance',
        error: 'Order retrieval performance below threshold',
        severity: 'medium'
      });
    }
  }

  /**
   * Run integration tests
   */
  async runIntegrationTests() {
    console.log(chalk.blue('\n🔗 Running integration tests...\n'));
    
    try {
      // Test complete payment workflow
      await this.testCompletePaymentWorkflow();
      console.log(chalk.green('✅ Complete payment workflow test passed'));
      
      // Test webhook integration
      await this.testWebhookIntegration();
      console.log(chalk.green('✅ Webhook integration test passed'));
      
      // Test Discord integration
      await this.testDiscordIntegration();
      console.log(chalk.green('✅ Discord integration test passed'));
      
      this.results.integration.status = 'pass';
      
    } catch (error) {
      this.results.integration.status = 'fail';
      this.results.integration.error = error.message;
      
      this.results.issues.push({
        component: 'integration',
        error: error.message,
        severity: 'high'
      });
      
      throw error;
    }
  }

  /**
   * Test complete payment workflow
   */
  async testCompletePaymentWorkflow() {
    const paymentService = new UnifiedPaymentService();
    const webhookService = new WebhookAutoVerificationService();
    
    // 1. Create order
    const order = await paymentService.createOrder({
      type: ORDER_TYPES.TEAM_CLAIM,
      userId: 'integration-test-user',
      teamId: 'INTEGRATION_TEST',
      itemKey: 'TEST_ITEM',
      amount: 25.00,
      paymentMethod: PAYMENT_METHODS.ZELLE
    });
    
    if (order.status !== PAYMENT_STATUS.PENDING) {
      throw new Error('Order not created with PENDING status');
    }
    
    // 2. Auto-verify payment
    const verificationResult = await webhookService.autoVerifyByPaymentCode(
      `Payment for ${order.paymentCode}`,
      25.00,
      PAYMENT_METHODS.ZELLE
    );
    
    if (!verificationResult.success) {
      throw new Error('Auto-verification failed');
    }
    
    // 3. Check order status updated
    const verifiedOrder = await paymentService.getOrder(order.id);
    if (verifiedOrder.status !== PAYMENT_STATUS.PROCESSING) {
      throw new Error('Order status not updated after verification');
    }
    
    // 4. Complete order
    await paymentService.updateOrderStatus(order.id, PAYMENT_STATUS.COMPLETED);
    
    const completedOrder = await paymentService.getOrder(order.id);
    if (completedOrder.status !== PAYMENT_STATUS.COMPLETED) {
      throw new Error('Order completion failed');
    }
    
    // Cleanup
    const orders = await paymentService.getOrders();
    const cleanedOrders = orders.filter(o => o.id !== order.id);
    await paymentService.saveOrders(cleanedOrders);
  }

  /**
   * Test webhook integration
   */
  async testWebhookIntegration() {
    const webhookService = new WebhookAutoVerificationService();
    
    // Test payment code extraction patterns
    const testCases = [
      { memo: 'DAL-QB90XF-1234', expected: 'DAL-QB90XF-1234' },
      { memo: 'Payment for JAX-TEAM_CLAIM-5678', expected: 'JAX-TEAM_CLAIM-5678' },
      { memo: 'no code here', expected: null }
    ];
    
    testCases.forEach(testCase => {
      const extracted = webhookService.extractPaymentCode(testCase.memo, PAYMENT_METHODS.ZELLE);
      if (testCase.expected && (!extracted || !extracted.includes(testCase.expected))) {
        throw new Error(`Payment code extraction failed for: ${testCase.memo}`);
      }
      if (!testCase.expected && extracted) {
        throw new Error(`Unexpected payment code extracted from: ${testCase.memo}`);
      }
    });
    
    // Test webhook statistics
    const stats = webhookService.getVerificationStats();
    if (typeof stats.totalVerifications !== 'number') {
      throw new Error('Webhook statistics not properly formatted');
    }
  }

  /**
   * Test Discord integration
   */
  async testDiscordIntegration() {
    // This is a basic structure test since we can't test actual Discord interaction
    const mockClient = {
      isReady: () => true,
      on: () => {},
      guilds: { cache: { size: 1 } }
    };
    
    const integrationManager = new PaymentIntegrationManager(mockClient);
    
    const status = integrationManager.getStatus();
    if (!status || typeof status.initialized !== 'boolean') {
      throw new Error('Integration manager status invalid');
    }
    
    const webhookProcessors = integrationManager.getWebhookProcessors();
    if (!webhookProcessors.paypalWebhook || !webhookProcessors.manualVerification) {
      throw new Error('Webhook processors not configured');
    }
  }

  /**
   * Validate data integrity
   */
  async validateDataIntegrity() {
    console.log(chalk.blue('\n🔒 Validating data integrity...\n'));
    
    const paymentService = new UnifiedPaymentService();
    const orders = await paymentService.getOrders();
    
    // Check order structure
    orders.forEach((order, index) => {
      const requiredFields = ['id', 'type', 'status', 'userId', 'paymentMethod', 'paymentCode'];
      
      requiredFields.forEach(field => {
        if (!order[field]) {
          throw new Error(`Order ${index} missing required field: ${field}`);
        }
      });
      
      // Validate enum values
      if (!Object.values(ORDER_TYPES).includes(order.type)) {
        throw new Error(`Order ${index} has invalid type: ${order.type}`);
      }
      
      if (!Object.values(PAYMENT_STATUS).includes(order.status)) {
        throw new Error(`Order ${index} has invalid status: ${order.status}`);
      }
      
      if (!Object.values(PAYMENT_METHODS).includes(order.paymentMethod)) {
        throw new Error(`Order ${index} has invalid payment method: ${order.paymentMethod}`);
      }
    });
    
    console.log(chalk.green(`✅ Data integrity check passed for ${orders.length} orders`));
  }

  /**
   * Generate final assessment
   */
  generateFinalAssessment() {
    const componentResults = Object.values(this.results.components);
    const failedComponents = componentResults.filter(r => r.status === 'fail');
    const totalIssues = this.results.issues.length;
    const highSeverityIssues = this.results.issues.filter(i => i.severity === 'high').length;
    
    if (failedComponents.length === 0 && highSeverityIssues === 0) {
      this.results.overall = 'pass';
    } else if (failedComponents.length > 0 || highSeverityIssues > 0) {
      this.results.overall = 'fail';
    } else {
      this.results.overall = 'warning';
    }
    
    // Generate recommendations
    if (totalIssues > 0) {
      this.results.recommendations.push('Address all identified issues before deployment');
    }
    
    if (this.results.performance.orderCreation?.duration > 5000) {
      this.results.recommendations.push('Consider optimizing order creation performance');
    }
    
    if (failedComponents.length > 0) {
      this.results.recommendations.push(`Fix failed components: ${failedComponents.map(c => c.component).join(', ')}`);
    }
    
    this.results.recommendations.push('Run full test suite before production deployment');
    this.results.recommendations.push('Monitor system performance after deployment');
  }

  /**
   * Display validation results
   */
  displayResults() {
    const duration = Date.now() - this.startTime;
    
    console.log(chalk.cyan.bold('\n📋 VALIDATION RESULTS'));
    console.log(chalk.cyan('=====================\n'));
    
    // Overall status
    const statusColor = this.results.overall === 'pass' ? chalk.green : 
                       this.results.overall === 'fail' ? chalk.red : chalk.yellow;
    
    console.log(`Overall Status: ${statusColor.bold(this.results.overall.toUpperCase())}`);
    console.log(`Duration: ${duration}ms`);
    console.log(`Timestamp: ${this.results.timestamp}\n`);
    
    // Component results
    if (Object.keys(this.results.components).length > 0) {
      console.log(chalk.blue('Component Results:'));
      Object.entries(this.results.components).forEach(([name, result]) => {
        const color = result.status === 'pass' ? chalk.green : chalk.red;
        console.log(`  ${color(result.status.padEnd(4))} ${name} (${result.duration}ms)`);
      });
      console.log('');
    }
    
    // Performance results
    if (Object.keys(this.results.performance).length > 0) {
      console.log(chalk.blue('Performance Results:'));
      Object.entries(this.results.performance).forEach(([test, result]) => {
        console.log(`  ${test}: ${JSON.stringify(result, null, 2)}`);
      });
      console.log('');
    }
    
    // Issues
    if (this.results.issues.length > 0) {
      console.log(chalk.red('Issues Found:'));
      this.results.issues.forEach((issue, index) => {
        const severityColor = issue.severity === 'high' ? chalk.red : 
                             issue.severity === 'medium' ? chalk.yellow : chalk.blue;
        console.log(`  ${index + 1}. [${severityColor(issue.severity.toUpperCase())}] ${issue.component}: ${issue.error}`);
      });
      console.log('');
    }
    
    // Recommendations
    if (this.results.recommendations.length > 0) {
      console.log(chalk.yellow('Recommendations:'));
      this.results.recommendations.forEach((rec, index) => {
        console.log(`  ${index + 1}. ${rec}`);
      });
      console.log('');
    }
    
    // Final message
    if (this.results.overall === 'pass') {
      console.log(chalk.green.bold('🎉 System is ready for deployment!'));
    } else if (this.results.overall === 'fail') {
      console.log(chalk.red.bold('🚨 System requires fixes before deployment!'));
    } else {
      console.log(chalk.yellow.bold('⚠️  System has warnings - review before deployment'));
    }
  }

  /**
   * Generate validation report
   */
  async generateValidationReport() {
    const reportPath = path.join(__dirname, '..', 'storage', `validation-report-${Date.now()}.json`);
    
    const fullReport = {
      ...this.results,
      metadata: {
        validator: 'UnifiedSystemValidator',
        version: '1.0.0',
        nodeVersion: process.version,
        platform: process.platform,
        workingDirectory: process.cwd()
      }
    };
    
    await fs.writeFile(reportPath, JSON.stringify(fullReport, null, 2));
    console.log(chalk.blue(`\n📄 Validation report saved: ${reportPath}`));
  }
}

// CLI Configuration
program
  .name('validate-unified-system')
  .description('Validate unified payment system deployment')
  .version('1.0.0')
  .option('-c, --component <name>', 'Validate specific component only')
  .option('-p, --performance', 'Run performance benchmarks')
  .option('-i, --integration', 'Run integration tests')
  .option('-f, --full', 'Run complete validation suite')
  .option('--fix', 'Attempt to fix detected issues')
  .option('--no-report', 'Skip generating validation report')
  .action(async (options) => {
    const validator = new UnifiedSystemValidator(options);
    const exitCode = await validator.execute();
    process.exit(exitCode);
  });

// Execute if called directly
if (require.main === module) {
  program.parse(process.argv);
}

module.exports = UnifiedSystemValidator;