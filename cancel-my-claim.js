/**
 * Quick script to cancel your pending claim for testing
 */

const { loadData, saveData } = require('./services/storage');

console.log('🧹 Cleaning up test data...\n');

// Clear your pending claims
const pendingClaims = {};
saveData('pending-claims', pendingClaims);
console.log('✅ Cleared pending claims');

// Clear your orders
const orders = [];
saveData('orders', orders);
console.log('✅ Cleared orders');

// Clear pending approvals
const approvals = [];
saveData('pending-approvals', approvals);
console.log('✅ Cleared pending approvals');

// Clear manual orders
const manualOrders = [];
saveData('manual-orders', manualOrders);
console.log('✅ Cleared manual orders');

console.log('\n🎉 All cleared! You can now claim teams freely for testing.');
console.log('💡 Use this script anytime you get stuck: node cancel-my-claim.js');