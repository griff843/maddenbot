#!/usr/bin/env node

/**
 * PayPal Setup Validation Script
 * 
 * This script validates that the PayPal integration is properly configured
 * and ready for use with the UNIT MAD Dev Shop bot.
 */

require('dotenv').config();

const config = require('../config');

console.log('🔍 PayPal Setup Validation');
console.log('==========================\n');

// Check environment variables
console.log('📋 Environment Variables:');
const requiredVars = [
  'PAYPAL_ENV',
  'PAYPAL_CLIENT_ID', 
  'PAYPAL_CLIENT_SECRET',
  'PUBLIC_BASE_URL'
];

const optionalVars = [
  'PAYPAL_WEBHOOK_ID'
];

let allRequired = true;

requiredVars.forEach(varName => {
  const value = process.env[varName];
  const status = value ? '✅' : '❌';
  const displayValue = value ? 
    (varName.includes('SECRET') ? `${value.substring(0, 8)}...` : value) : 
    'NOT SET';
  
  console.log(`  ${status} ${varName}: ${displayValue}`);
  
  if (!value) allRequired = false;
});

optionalVars.forEach(varName => {
  const value = process.env[varName];
  const status = value ? '✅' : '⚠️ ';
  const displayValue = value ? 
    (varName.includes('SECRET') ? `${value.substring(0, 8)}...` : value) : 
    'NOT SET (webhooks disabled)';
  
  console.log(`  ${status} ${varName}: ${displayValue}`);
});

console.log('');

if (!allRequired) {
  console.log('❌ Missing required environment variables. PayPal integration will not work.');
  console.log('');
  console.log('To fix this:');
  console.log('1. Create a PayPal developer account at https://developer.paypal.com');
  console.log('2. Create an application in the PayPal Developer Dashboard');
  console.log('3. Get your Client ID and Client Secret');
  console.log('4. Set the environment variables in your .env file');
  console.log('');
  process.exit(1);
}

// Test service initialization
console.log('🚀 Testing PayPal Service Initialization:');

try {
  const PayPalService = require('../services/payments/paypal');
  console.log('  ✅ PayPal service initialized successfully');
  
  const envInfo = PayPalService.getEnvironmentInfo();
  console.log(`  ✅ Environment: ${envInfo.environment}`);
  console.log(`  ✅ API Base: ${envInfo.apiBase}`);
  console.log(`  ✅ Test Mode: ${envInfo.testMode ? 'ENABLED' : 'DISABLED'}`);
  
  if (envInfo.webhookConfigured) {
    console.log('  ✅ Webhooks configured');
  } else {
    console.log('  ⚠️  Webhooks not configured (manual order processing required)');
  }
  
} catch (error) {
  console.log('  ❌ PayPal service initialization failed:', error.message);
  process.exit(1);
}

console.log('');

// Test basic functionality
console.log('🧪 Testing Basic Functionality:');

try {
  const PayPalService = require('../services/payments/paypal');
  
  // Test nonce generation
  const nonce1 = PayPalService.generateNonce();
  const nonce2 = PayPalService.generateNonce();
  
  if (nonce1 && nonce2 && nonce1 !== nonce2) {
    console.log('  ✅ Nonce generation working');
  } else {
    console.log('  ❌ Nonce generation failed');
  }
  
  // Test custom ID parsing
  const testCustomId = '123456789|XF_95|abc12def';
  const parsed = PayPalService.parseCustomId(testCustomId);
  
  if (parsed && parsed.userId === '123456789' && parsed.itemKey === 'XF_95') {
    console.log('  ✅ Custom ID parsing working');
  } else {
    console.log('  ❌ Custom ID parsing failed');
  }
  
} catch (error) {
  console.log('  ❌ Basic functionality test failed:', error.message);
}

console.log('');

// Environment-specific guidance
const env = process.env.PAYPAL_ENV || 'sandbox';
console.log('🎯 Environment-Specific Guidance:');

if (env === 'sandbox') {
  console.log('  📝 Using SANDBOX environment - good for testing');
  console.log('  🔗 Dashboard: https://developer.paypal.com/developer/applications');
  console.log('  💳 Test with PayPal sandbox accounts');
  console.log('  ⚠️  Remember to switch to LIVE for production!');
} else if (env === 'live') {
  console.log('  🚨 Using LIVE environment - REAL MONEY!');
  console.log('  🔗 Dashboard: https://www.paypal.com/merchantapps');
  console.log('  💰 Payments will be processed for real');
  console.log('  ✅ Make sure you have tested thoroughly in sandbox first');
} else {
  console.log('  ❌ Invalid PAYPAL_ENV value. Must be "sandbox" or "live"');
}

console.log('');

// Integration checklist
console.log('📋 Integration Checklist:');
console.log('  🔲 Set up PayPal Developer account');
console.log('  🔲 Create PayPal application');
console.log('  🔲 Configure environment variables');
console.log('  🔲 Test in sandbox environment');
console.log('  🔲 Set up webhook endpoints (optional)');
console.log('  🔲 Test webhook verification');
console.log('  🔲 Integrate with Discord commands');
console.log('  🔲 Test complete purchase flow');
console.log('  🔲 Switch to live environment for production');

console.log('');

// Final status
if (allRequired) {
  console.log('🎉 PayPal integration is properly configured and ready to use!');
  console.log('');
  console.log('Next steps:');
  console.log('1. Run the test suite: node tests/paypal-service.test.js');
  console.log('2. Check the integration example: examples/paypal-integration-example.js');
  console.log('3. Implement Discord commands using the provided patterns');
} else {
  console.log('❌ PayPal integration is not ready. Please fix the issues above.');
}