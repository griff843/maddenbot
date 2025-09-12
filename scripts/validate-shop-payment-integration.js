/**
 * Shop Payment Integration Validation Script
 * 
 * Validates that all components of the shop payment system are properly
 * integrated and ready for production deployment.
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Validating Shop Payment Integration...\n');

// Track validation results
const results = {
  passed: 0,
  failed: 0,
  warnings: 0,
  issues: []
};

function validate(description, condition, isWarning = false) {
  if (condition) {
    console.log(`✅ ${description}`);
    results.passed++;
  } else {
    const status = isWarning ? '⚠️' : '❌';
    console.log(`${status} ${description}`);
    if (isWarning) {
      results.warnings++;
    } else {
      results.failed++;
      results.issues.push(description);
    }
  }
}

// 1. File Structure Validation
console.log('📁 File Structure:');

const requiredFiles = [
  'commands/shop.js',
  'services/payments/paypal.js',
  'services/payments/manual.js',
  'utils/shop-embeds.js',
  'handlers/transaction-buttons.js',
  'data/devshop.js',
  'data/transaction-manager.js'
];

requiredFiles.forEach(filePath => {
  const fullPath = path.join(__dirname, '..', filePath);
  validate(`${filePath} exists`, fs.existsSync(fullPath));
});

// 2. Core Dependencies
console.log('\n📦 Dependencies:');

try {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
  
  validate('discord.js dependency', !!deps['discord.js']);
  validate('uuid dependency', !!deps['uuid']);
  validate('jest dependency (dev)', !!deps['jest'], true);
} catch (error) {
  validate('package.json readable', false);
}

// 3. Shop Command Integration
console.log('\n🛒 Shop Command:');

try {
  const shopCommand = require(path.join(__dirname, '..', 'commands', 'shop.js'));
  
  validate('Shop command exports data', !!shopCommand.data);
  validate('Shop command exports execute', !!shopCommand.execute);
  validate('Shop command exports handleButtonInteraction', !!shopCommand.handleButtonInteraction);
  validate('Shop command exports showPaymentMethodSelection', !!shopCommand.showPaymentMethodSelection);
  validate('Shop command exports handlePayPalCheckout', !!shopCommand.handlePayPalCheckout);
  validate('Shop command exports handleManualPayment', !!shopCommand.handleManualPayment);
  
  // Check if shop command includes buy subcommand
  const buySubcommand = shopCommand.data.options.find(opt => opt.name === 'buy');
  validate('Shop command has buy subcommand', !!buySubcommand);
  
  if (buySubcommand) {
    validate('Buy subcommand has item option', !!buySubcommand.options.find(opt => opt.name === 'item'));
    validate('Buy subcommand has player option', !!buySubcommand.options.find(opt => opt.name === 'player'));
    validate('Buy subcommand has quantity option', !!buySubcommand.options.find(opt => opt.name === 'quantity'));
  }
  
} catch (error) {
  validate('Shop command loads without errors', false);
  console.log(`   Error: ${error.message}`);
}

// 4. Payment Services
console.log('\n💳 Payment Services:');

try {
  const paypalService = require(path.join(__dirname, '..', 'services', 'payments', 'paypal.js'));
  validate('PayPal service loads', !!paypalService);
  validate('PayPal service has createOrder method', typeof paypalService.createOrder === 'function');
  validate('PayPal service has captureOrder method', typeof paypalService.captureOrder === 'function');
  validate('PayPal service has getOrderDetails method', typeof paypalService.getOrderDetails === 'function');
} catch (error) {
  validate('PayPal service loads without errors', false);
  console.log(`   Error: ${error.message}`);
}

try {
  const { ManualPaymentService, MANUAL_PAYMENT_METHODS, MANUAL_PAYMENT_STATUS } = 
    require(path.join(__dirname, '..', 'services', 'payments', 'manual.js'));
  
  validate('Manual payment service loads', !!ManualPaymentService);
  validate('Manual payment methods exported', !!MANUAL_PAYMENT_METHODS);
  validate('Manual payment status constants exported', !!MANUAL_PAYMENT_STATUS);
  
  const manualService = new ManualPaymentService();
  validate('Manual service instantiates', !!manualService);
  validate('Manual service has createManualOrder method', typeof manualService.createManualOrder === 'function');
  validate('Manual service has uploadReceipt method', typeof manualService.uploadReceipt === 'function');
  validate('Manual service has approvePayment method', typeof manualService.approvePayment === 'function');
  validate('Manual service has createOrderButtons method', typeof manualService.createOrderButtons === 'function');
  
  validate('ZELLE method defined', !!MANUAL_PAYMENT_METHODS.ZELLE);
  validate('CHIME method defined', !!MANUAL_PAYMENT_METHODS.CHIME);
  validate('CASHAPP method defined', !!MANUAL_PAYMENT_METHODS.CASHAPP);
} catch (error) {
  validate('Manual payment service loads without errors', false);
  console.log(`   Error: ${error.message}`);
}

// 5. Shop Embeds Utility
console.log('\n🎨 Shop Embeds:');

try {
  const { ShopEmbeds } = require(path.join(__dirname, '..', 'utils', 'shop-embeds.js'));
  
  validate('ShopEmbeds utility loads', !!ShopEmbeds);
  validate('ShopEmbeds has createPaymentMethodSelection', typeof ShopEmbeds.createPaymentMethodSelection === 'function');
  validate('ShopEmbeds has createPayPalCheckout', typeof ShopEmbeds.createPayPalCheckout === 'function');
  validate('ShopEmbeds has createManualPaymentInstructions', typeof ShopEmbeds.createManualPaymentInstructions === 'function');
  validate('ShopEmbeds has createPaymentMethodButtons', typeof ShopEmbeds.createPaymentMethodButtons === 'function');
  validate('ShopEmbeds has createPayPalButtons', typeof ShopEmbeds.createPayPalButtons === 'function');
  validate('ShopEmbeds has createPaymentError', typeof ShopEmbeds.createPaymentError === 'function');
} catch (error) {
  validate('ShopEmbeds utility loads without errors', false);
  console.log(`   Error: ${error.message}`);
}

// 6. Button Handler Integration
console.log('\n🔘 Button Handlers:');

try {
  const { handleTransactionButtons } = require(path.join(__dirname, '..', 'handlers', 'transaction-buttons.js'));
  validate('Transaction button handlers load', !!handleTransactionButtons);
  validate('handleTransactionButtons is function', typeof handleTransactionButtons === 'function');
} catch (error) {
  validate('Button handlers load without errors', false);
  console.log(`   Error: ${error.message}`);
}

// 7. Index.js Integration
console.log('\n🔧 Index.js Integration:');

try {
  const indexContent = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  
  validate('Index.js includes shop button routing', indexContent.includes("interaction.customId.startsWith('shop_')"));
  validate('Index.js includes paypal button routing', indexContent.includes("interaction.customId.startsWith('paypal_')"));
  validate('Index.js includes manual button routing', indexContent.includes("interaction.customId.startsWith('manual_')"));
  validate('Index.js includes cancel payment routing', indexContent.includes("interaction.customId.startsWith('cancel_payment_')"));
  validate('Index.js includes transaction button handler import', indexContent.includes('handleTransactionButtons'));
  validate('Index.js includes ManualPaymentService import', indexContent.includes('ManualPaymentService'));
} catch (error) {
  validate('Index.js is readable', false);
  console.log(`   Error: ${error.message}`);
}

// 8. Environment Variables Check
console.log('\n🌐 Environment Configuration:');

validate('PAYPAL_CLIENT_ID configured', !!process.env.PAYPAL_CLIENT_ID, true);
validate('PAYPAL_CLIENT_SECRET configured', !!process.env.PAYPAL_CLIENT_SECRET, true);
validate('PUBLIC_BASE_URL configured', !!process.env.PUBLIC_BASE_URL, true);
validate('MANUAL_ZELLE configured', !!process.env.MANUAL_ZELLE, true);
validate('MANUAL_CHIME configured', !!process.env.MANUAL_CHIME, true);
validate('MANUAL_CASHAPP configured', !!process.env.MANUAL_CASHAPP, true);

// 9. Storage Directory Check
console.log('\n💾 Storage:');

const storageDir = path.join(__dirname, '..', 'storage');
validate('Storage directory exists', fs.existsSync(storageDir));

try {
  // Check if storage files can be created (for manual payments)
  const testFile = path.join(storageDir, 'test-write.json');
  fs.writeFileSync(testFile, '[]');
  fs.unlinkSync(testFile);
  validate('Storage directory is writable', true);
} catch (error) {
  validate('Storage directory is writable', false);
}

// 10. Test File Validation
console.log('\n🧪 Test Files:');

validate('Integration test exists', fs.existsSync(path.join(__dirname, '..', 'tests', 'integration', 'shop-payment-integration.test.js')));
validate('Example flow exists', fs.existsSync(path.join(__dirname, '..', 'examples', 'complete-shop-payment-flow.js')));

// 11. Code Quality Checks
console.log('\n📝 Code Quality:');

try {
  const shopCode = fs.readFileSync(path.join(__dirname, '..', 'commands', 'shop.js'), 'utf8');
  
  validate('Shop command uses proper error handling', shopCode.includes('try {') && shopCode.includes('catch'));
  validate('Shop command uses proper button encoding', shopCode.includes('Buffer.from') && shopCode.includes('toString(\'base64\')'));
  validate('Shop command validates user ownership', shopCode.includes('userIdFromButton !== userId'));
  validate('Shop command includes comprehensive error messages', shopCode.includes('ShopEmbeds.createPaymentError'));
} catch (error) {
  validate('Code quality check failed', false);
}

// Summary
console.log('\n' + '='.repeat(60));
console.log('📊 VALIDATION SUMMARY');
console.log('='.repeat(60));

console.log(`✅ Passed: ${results.passed}`);
console.log(`❌ Failed: ${results.failed}`);
console.log(`⚠️  Warnings: ${results.warnings}`);

if (results.failed === 0) {
  console.log('\n🎉 ALL CORE VALIDATIONS PASSED!');
  console.log('✅ Shop payment integration is ready for deployment.');
} else {
  console.log('\n❌ VALIDATION FAILED');
  console.log('❗ The following issues must be resolved:');
  results.issues.forEach(issue => {
    console.log(`   • ${issue}`);
  });
}

if (results.warnings > 0) {
  console.log('\n⚠️  WARNINGS (Recommended but not required):');
  console.log('   • Some environment variables are not configured');
  console.log('   • These may be needed for production deployment');
}

console.log('\n🚀 NEXT STEPS:');
if (results.failed === 0) {
  console.log('1. Configure production environment variables');
  console.log('2. Run integration tests: npm test tests/integration/shop-payment-integration.test.js');
  console.log('3. Deploy to staging for user testing');
  console.log('4. Test all payment flows manually');
  console.log('5. Deploy to production');
} else {
  console.log('1. Fix the validation errors listed above');
  console.log('2. Re-run this validation script');
  console.log('3. Proceed with deployment once all validations pass');
}

console.log('\n💡 TESTING COMMANDS:');
console.log('/shop buy item:QB_90_XF player:Test Player');
console.log('/shop buy item:NP quantity:5');
console.log('/shop buy-all');

process.exit(results.failed > 0 ? 1 : 0);