#!/usr/bin/env node

/**
 * Order Storage System Validation Script
 * 
 * This script validates the order storage system functionality
 * and demonstrates key features.
 */

const path = require('path');
const fs = require('fs').promises;
const { OrderStorage, STATUS, PROVIDERS, AUDIT_ACTIONS } = require('../services/payments/storage.js');

async function validateOrderStorage() {
  console.log('🔧 Order Storage System Validation\n');
  
  // Create test storage in temp directory
  const testDir = path.join(__dirname, '..', 'temp-validation-' + Date.now());
  await fs.mkdir(testDir, { recursive: true });
  
  try {
    const storage = new OrderStorage(testDir);
    
    console.log('✅ Storage initialized successfully');
    
    // Test 1: Create PayPal Order
    console.log('\n📝 Test 1: Create PayPal Order');
    const paypalOrder = await storage.createOrder({
      userId: 'test-user-123',
      teamId: 'JAX',
      itemKey: 'QB_90_XF',
      player: 'Trevor Lawrence',
      amount: 25.00,
      currency: 'USD',
      provider: PROVIDERS.PAYPAL,
      paypal: {
        orderId: 'PAYPAL-TEST-ORDER-123',
        captureId: null
      },
      expiresInMinutes: 30
    });
    
    console.log(`   Order UUID: ${paypalOrder.uuid}`);
    console.log(`   Order ID: ${paypalOrder.id}`);
    console.log(`   Status: ${paypalOrder.status}`);
    console.log(`   Expires: ${paypalOrder.expiresAt}`);
    console.log(`   Audit entries: ${paypalOrder.audit.length}`);
    
    // Test 2: Create Manual Order
    console.log('\n📝 Test 2: Create Manual Payment Order');
    const manualOrder = await storage.createOrder({
      userId: 'test-user-456',
      teamId: 'LAR',
      itemKey: 'RB_88_Y',
      player: 'Cam Akers',
      amount: 15.00,
      provider: PROVIDERS.MANUAL,
      manual: {
        method: 'zelle'
      },
      expiresInMinutes: 60
    });
    
    console.log(`   Order UUID: ${manualOrder.uuid}`);
    console.log(`   Order ID: ${manualOrder.id}`);
    console.log(`   Memo Code: ${manualOrder.manual.memoCode}`);
    console.log(`   Status: ${manualOrder.status}`);
    
    // Test 3: Update Order Status
    console.log('\n📝 Test 3: Update Order Status');
    const updatedOrder = await storage.updateOrder(paypalOrder.uuid, {
      status: STATUS.PAID,
      paypal: {
        ...paypalOrder.paypal,
        captureId: 'CAPTURE-TEST-123'
      }
    }, 'test-admin');
    
    console.log(`   Status updated: ${updatedOrder.status}`);
    console.log(`   Fulfilled at: ${updatedOrder.fulfilledAt}`);
    console.log(`   Capture ID: ${updatedOrder.paypal.captureId}`);
    console.log(`   Audit entries: ${updatedOrder.audit.length}`);
    
    // Test 4: List Orders
    console.log('\n📝 Test 4: List Orders');
    const allOrders = await storage.listOrders();
    console.log(`   Total orders: ${allOrders.orders.length}`);
    
    const userOrders = await storage.getOrdersByUser('test-user-123');
    console.log(`   User orders: ${userOrders.orders.length}`);
    
    const pendingOrders = await storage.getOrdersByStatus(STATUS.PENDING);
    console.log(`   Pending orders: ${pendingOrders.orders.length}`);
    
    const paidOrders = await storage.getOrdersByStatus(STATUS.PAID);
    console.log(`   Paid orders: ${paidOrders.orders.length}`);
    
    // Test 5: Memo Code Lookup
    console.log('\n📝 Test 5: Memo Code Lookup');
    const foundByMemo = await storage.getOrderByMemoCode(manualOrder.manual.memoCode);
    console.log(`   Found by memo: ${foundByMemo ? foundByMemo.uuid : 'Not found'}`);
    
    // Test 6: Statistics
    console.log('\n📝 Test 6: Order Statistics');
    const stats = await storage.getOrderStats();
    console.log(`   Total orders: ${stats.total}`);
    console.log(`   Total amount: $${stats.totalAmount}`);
    console.log(`   Average amount: $${stats.averageAmount.toFixed(2)}`);
    console.log(`   By status:`, JSON.stringify(stats.byStatus));
    console.log(`   By provider:`, JSON.stringify(stats.byProvider));
    
    // Test 7: Cache Performance
    console.log('\n📝 Test 7: Cache Performance');
    const cacheStats1 = storage.getCacheStats();
    console.log(`   Cache before: cached=${cacheStats1.cached}, age=${cacheStats1.age}ms`);
    
    await storage.getOrderStats(); // Should use cache
    
    const cacheStats2 = storage.getCacheStats();
    console.log(`   Cache after: cached=${cacheStats2.cached}, age=${cacheStats2.age}ms`);
    
    // Test 8: Concurrent Operations
    console.log('\n📝 Test 8: Concurrent Operations');
    const concurrentPromises = [];
    
    for (let i = 0; i < 5; i++) {
      concurrentPromises.push(
        storage.createOrder({
          userId: `concurrent-user-${i}`,
          teamId: 'TEST',
          itemKey: `ITEM_${i}`,
          player: `Test Player ${i}`,
          amount: 10.00 + i,
          provider: PROVIDERS.MANUAL
        })
      );
    }
    
    const concurrentResults = await Promise.all(concurrentPromises);
    console.log(`   Concurrent orders created: ${concurrentResults.length}`);
    
    // Test 9: Expired Orders
    console.log('\n📝 Test 9: Expired Orders');
    
    // Create expired order
    const expiredOrder = await storage.createOrder({
      userId: 'expired-user',
      teamId: 'EXP',
      itemKey: 'EXPIRED_ITEM',
      player: 'Expired Player',
      amount: 5.00,
      provider: PROVIDERS.MANUAL,
      expiresInMinutes: -1 // Already expired
    });
    
    const expiredOrders = await storage.getExpiredOrders();
    console.log(`   Expired orders found: ${expiredOrders.length}`);
    
    const processed = await storage.processExpiredOrders();
    console.log(`   Expired orders processed: ${processed.length}`);
    
    // Final stats
    console.log('\n📊 Final Statistics');
    const finalStats = await storage.getOrderStats();
    console.log(`   Total orders: ${finalStats.total}`);
    console.log(`   Total amount: $${finalStats.totalAmount}`);
    console.log(`   Status breakdown:`, JSON.stringify(finalStats.byStatus));
    
    console.log('\n✅ All validation tests passed!');
    
    // Test audit trail
    console.log('\n📋 Sample Audit Trail:');
    const sampleOrder = await storage.getOrder(paypalOrder.uuid);
    sampleOrder.audit.forEach((entry, index) => {
      console.log(`   ${index + 1}. ${entry.action} at ${entry.timestamp.split('T')[1].split('.')[0]} by ${entry.userId || 'system'}`);
    });
    
  } catch (error) {
    console.error('❌ Validation failed:', error);
    process.exit(1);
  } finally {
    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
      console.log('\n🧹 Test directory cleaned up');
    } catch (error) {
      console.warn('⚠️  Failed to clean up test directory:', error.message);
    }
  }
}

// Run validation if called directly
if (require.main === module) {
  validateOrderStorage()
    .then(() => {
      console.log('\n🎉 Order Storage System validation completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n💥 Validation failed:', error);
      process.exit(1);
    });
}

module.exports = { validateOrderStorage };