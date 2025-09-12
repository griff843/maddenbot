/**
 * Cleanup script to fix duplicate orders issue
 */

const { UnifiedPaymentService } = require('../services/payments/unified-payment-service');
const { PaymentApprovalService } = require('../services/payment-approval');

async function cleanupDuplicateOrders() {
  console.log('🧹 Starting duplicate order cleanup...');
  
  try {
    const paymentService = new UnifiedPaymentService();
    const approvalService = new PaymentApprovalService();
    
    // Get all pending orders
    const orders = await paymentService.getOrdersByStatus('pending');
    const teamClaimOrders = orders.filter(o => o.type === 'team_claim');
    
    console.log(`📊 Found ${teamClaimOrders.length} pending team claim orders`);
    
    // Group orders by user and team
    const orderGroups = {};
    teamClaimOrders.forEach(order => {
      const key = `${order.userId}_${order.teamId}`;
      if (!orderGroups[key]) orderGroups[key] = [];
      orderGroups[key].push(order);
    });
    
    let cleanedCount = 0;
    const duplicateGroups = Object.entries(orderGroups).filter(([key, orders]) => orders.length > 1);
    
    console.log(`🔍 Found ${duplicateGroups.length} groups with duplicates`);
    
    for (const [key, groupOrders] of duplicateGroups) {
      // Keep the most recent order, cancel the rest
      const sortedOrders = groupOrders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const keepOrder = sortedOrders[0];
      const duplicateOrders = sortedOrders.slice(1);
      
      console.log(`🗑️ Cleaning ${duplicateOrders.length} duplicates for ${key}, keeping ${keepOrder.id}`);
      
      for (const dupOrder of duplicateOrders) {
        await paymentService.updateOrderStatus(dupOrder.id, 'cancelled', {
          reason: 'duplicate_cleanup_script',
          keptOrderId: keepOrder.id,
          cleanedAt: new Date().toISOString()
        });
        cleanedCount++;
      }
    }
    
    console.log(`✅ Cleanup complete! Cancelled ${cleanedCount} duplicate orders`);
    
    // Also cleanup any orphaned approvals
    const result = await approvalService.cleanupDuplicateOrders();
    console.log(`🧹 Additional cleanup result: ${result.cleanedCount || 0} more orders cleaned`);
    
    return { success: true, totalCleaned: cleanedCount + (result.cleanedCount || 0) };
    
  } catch (error) {
    console.error('❌ Cleanup failed:', error);
    return { success: false, error: error.message };
  }
}

// Run the cleanup if this file is executed directly
if (require.main === module) {
  cleanupDuplicateOrders().then(result => {
    console.log('\n📋 Final Result:', result);
    process.exit(result.success ? 0 : 1);
  });
}

module.exports = { cleanupDuplicateOrders };