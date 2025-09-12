# Order Storage System Integration Guide

## Overview

The Order Storage System provides a robust, thread-safe solution for managing payment orders with atomic JSON operations, comprehensive indexing, audit trails, and data integrity features.

## Key Features

- **Atomic Operations**: Thread-safe file operations with file locking
- **Comprehensive Indexing**: Fast lookups by user, status, provider, memo code
- **Audit Trail**: Complete history of all operations
- **Backup & Recovery**: Automatic backups with configurable retention
- **Cache Management**: Performance optimization with intelligent caching
- **Data Validation**: Comprehensive validation and error handling
- **Concurrent Access**: Protection against race conditions

## Installation

```javascript
const { OrderStorage, STATUS, PROVIDERS, AUDIT_ACTIONS } = require('./services/payments/storage');
```

## Basic Usage

### Initialize Storage

```javascript
const storage = new OrderStorage();
// Or with custom directory
const storage = new OrderStorage('/path/to/storage');
```

### Create Orders

#### PayPal Order
```javascript
const paypalOrder = await storage.createOrder({
  userId: 'user123',
  teamId: 'JAX',
  itemKey: 'QB_90_XF',
  player: 'Trevor Lawrence',
  amount: 25.00,
  currency: 'USD',
  provider: PROVIDERS.PAYPAL,
  paypal: {
    orderId: 'PAYPAL-ORDER-123',
    captureId: null
  },
  expiresInMinutes: 30
});

console.log('Order created:', paypalOrder.uuid);
console.log('PayPal Order ID:', paypalOrder.paypal.orderId);
```

#### Manual Payment Order
```javascript
const manualOrder = await storage.createOrder({
  userId: 'user456',
  teamId: 'LAR',
  itemKey: 'RB_88_Y',
  player: 'Cam Akers',
  amount: 15.00,
  provider: PROVIDERS.MANUAL,
  manual: {
    method: 'zelle',
    attachments: []
  },
  expiresInMinutes: 60
});

console.log('Order created:', manualOrder.uuid);
console.log('Memo Code:', manualOrder.manual.memoCode);
```

### Retrieve Orders

#### Get Single Order
```javascript
const order = await storage.getOrder('order-uuid-123');
if (order) {
  console.log('Order found:', order);
} else {
  console.log('Order not found');
}
```

#### Get Orders by User
```javascript
const userOrders = await storage.getOrdersByUser('user123', {
  limit: 10,
  offset: 0,
  sortBy: 'createdAt',
  sortOrder: 'desc'
});

console.log(`Found ${userOrders.orders.length} orders for user`);
console.log('Pagination:', userOrders.pagination);
```

#### Get Orders by Status
```javascript
const pendingOrders = await storage.getOrdersByStatus(STATUS.PENDING);
console.log(`${pendingOrders.orders.length} pending orders`);
```

#### Filter Orders
```javascript
const filteredOrders = await storage.listOrders({
  userId: 'user123',
  status: STATUS.PENDING,
  provider: PROVIDERS.PAYPAL,
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31'),
  limit: 20,
  offset: 0,
  sortBy: 'amount',
  sortOrder: 'desc'
});
```

### Update Orders

#### Update Order Status
```javascript
const updatedOrder = await storage.updateOrder('order-uuid-123', {
  status: STATUS.PAID,
  paypal: {
    ...existingOrder.paypal,
    captureId: 'CAPTURE-123'
  }
}, 'admin-user-id');

console.log('Order updated:', updatedOrder.status);
console.log('Audit trail entries:', updatedOrder.audit.length);
```

#### Process Payment
```javascript
// Mark order as paid
await storage.updateOrder(orderId, {
  status: STATUS.PAID,
  paypal: {
    orderId: 'PAYPAL-123',
    captureId: 'CAPTURE-456'
  }
}, 'system');

// The system automatically:
// - Sets fulfilledAt timestamp
// - Creates audit trail entries
// - Updates indices
// - Triggers backup
```

### Specialized Lookups

#### Find Order by Memo Code
```javascript
const order = await storage.getOrderByMemoCode('JAX-QB90XF-1234');
if (order) {
  console.log('Found manual payment order:', order.uuid);
}
```

#### Get Expired Orders
```javascript
const expiredOrders = await storage.getExpiredOrders();
console.log(`${expiredOrders.length} orders have expired`);

// Process expired orders
const processed = await storage.processExpiredOrders();
console.log(`Processed ${processed.length} expired orders`);
```

### Statistics and Reporting

```javascript
const stats = await storage.getOrderStats();

console.log('Total Orders:', stats.total);
console.log('Total Amount:', stats.totalAmount);
console.log('Average Amount:', stats.averageAmount);

console.log('By Status:', stats.byStatus);
console.log('By Provider:', stats.byProvider);

console.log('Last 30 days:', stats.last30Days);
```

## Advanced Usage

### Cache Management

```javascript
// Check cache status
const cacheStats = storage.getCacheStats();
console.log('Cache age:', cacheStats.age, 'ms');

// Clear cache to force fresh data
storage.clearCache();
```

### Error Handling

```javascript
try {
  const order = await storage.createOrder(orderData);
  console.log('Order created successfully');
} catch (error) {
  console.error('Failed to create order:', error.message);
  
  if (error.message.includes('Lock')) {
    console.log('Storage is busy, retry later');
  } else if (error.message.includes('validation')) {
    console.log('Invalid order data provided');
  }
}
```

### Concurrent Operations

```javascript
// Safe to run concurrent operations
const promises = [
  storage.createOrder(orderData1),
  storage.createOrder(orderData2),
  storage.updateOrder(orderId, updates),
  storage.processExpiredOrders()
];

const results = await Promise.all(promises);
console.log('All operations completed successfully');
```

## Integration Examples

### Discord Bot Integration

```javascript
// commands/store.js
const { OrderStorage, STATUS, PROVIDERS } = require('../services/payments/storage');

class StoreCommand {
  constructor() {
    this.orderStorage = new OrderStorage();
  }

  async handlePurchase(interaction, itemKey, paymentMethod) {
    try {
      const orderData = {
        userId: interaction.user.id,
        teamId: interaction.member.roles.cache.find(r => r.name.includes('Team'))?.name,
        itemKey: itemKey,
        player: this.getPlayerFromItem(itemKey),
        amount: this.getItemPrice(itemKey),
        provider: paymentMethod === 'paypal' ? PROVIDERS.PAYPAL : PROVIDERS.MANUAL,
        expiresInMinutes: paymentMethod === 'paypal' ? 30 : 60
      };

      if (paymentMethod === 'paypal') {
        // Create PayPal order first
        const paypalOrder = await this.createPayPalOrder(orderData.amount);
        orderData.paypal = { orderId: paypalOrder.id };
      }

      const order = await this.orderStorage.createOrder(orderData);
      
      return {
        success: true,
        order: order,
        message: this.formatOrderMessage(order)
      };
    } catch (error) {
      console.error('Purchase failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async checkOrderStatus(userId, orderId) {
    const order = await this.orderStorage.getOrder(orderId);
    if (!order || order.userId !== userId) {
      return { found: false };
    }

    return {
      found: true,
      order: order,
      status: order.status,
      isExpired: new Date(order.expiresAt) < new Date()
    };
  }
}
```

### Admin Panel Integration

```javascript
// admin/orders.js
const { OrderStorage, STATUS } = require('../services/payments/storage');

class OrderManagement {
  constructor() {
    this.orderStorage = new OrderStorage();
  }

  async getPendingOrders() {
    const result = await this.orderStorage.getOrdersByStatus(STATUS.PENDING, {
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'asc'
    });
    
    return result.orders.map(order => ({
      ...order,
      timeRemaining: this.calculateTimeRemaining(order.expiresAt),
      isUrgent: this.isUrgent(order.expiresAt)
    }));
  }

  async approvePayment(orderId, adminId, captureId = null) {
    const order = await this.orderStorage.getOrder(orderId);
    if (!order) {
      throw new Error('Order not found');
    }

    const updates = { status: STATUS.PAID };
    
    if (order.provider === PROVIDERS.PAYPAL && captureId) {
      updates.paypal = { ...order.paypal, captureId };
    }

    return await this.orderStorage.updateOrder(orderId, updates, adminId);
  }

  async getDashboardStats() {
    const stats = await this.orderStorage.getOrderStats();
    const expiredCount = (await this.orderStorage.getExpiredOrders()).length;
    
    return {
      ...stats,
      expiredOrders: expiredCount,
      conversionRate: stats.byStatus[STATUS.PAID] / stats.total * 100
    };
  }
}
```

### Automated Processing

```javascript
// jobs/order-processor.js
const cron = require('node-cron');
const { OrderStorage } = require('../services/payments/storage');

class OrderProcessor {
  constructor() {
    this.orderStorage = new OrderStorage();
    this.setupCronJobs();
  }

  setupCronJobs() {
    // Process expired orders every 5 minutes
    cron.schedule('*/5 * * * *', async () => {
      try {
        const processed = await this.orderStorage.processExpiredOrders();
        if (processed.length > 0) {
          console.log(`Processed ${processed.length} expired orders`);
        }
      } catch (error) {
        console.error('Failed to process expired orders:', error);
      }
    });

    // Generate daily reports
    cron.schedule('0 0 * * *', async () => {
      await this.generateDailyReport();
    });
  }

  async generateDailyReport() {
    const stats = await this.orderStorage.getOrderStats();
    
    const report = {
      date: new Date().toISOString().split('T')[0],
      totalOrders: stats.total,
      totalRevenue: stats.totalAmount,
      pendingOrders: stats.byStatus.PENDING || 0,
      paidOrders: stats.byStatus.PAID || 0,
      expiredOrders: stats.byStatus.EXPIRED || 0
    };

    console.log('Daily Report:', report);
    // Send to monitoring/analytics service
  }
}

module.exports = OrderProcessor;
```

## Best Practices

### 1. Error Handling
Always wrap operations in try-catch blocks and handle specific error types:

```javascript
try {
  const order = await storage.createOrder(data);
} catch (error) {
  if (error.message.includes('Lock')) {
    // Retry after delay
  } else if (error.message.includes('validation')) {
    // Fix data and retry
  } else {
    // Log and handle unexpected errors
  }
}
```

### 2. Pagination for Large Datasets
Always use pagination when listing orders:

```javascript
const getOrdersPage = async (page = 0, limit = 20) => {
  return await storage.listOrders({
    limit: limit,
    offset: page * limit,
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });
};
```

### 3. Index-Based Filtering
Use indexed fields for better performance:

```javascript
// Efficient - uses indices
const userOrders = await storage.getOrdersByUser('user123');
const pendingOrders = await storage.getOrdersByStatus(STATUS.PENDING);

// Less efficient - requires full scan
const customFilters = await storage.listOrders({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31')
});
```

### 4. Batch Operations
Process multiple operations together when possible:

```javascript
// Good - single atomic operation
const promises = orders.map(order => 
  storage.updateOrder(order.uuid, { status: STATUS.EXPIRED }, 'system')
);
await Promise.all(promises);
```

### 5. Monitor Storage Health
Regularly check storage statistics:

```javascript
const stats = await storage.getOrderStats();
const cacheStats = storage.getCacheStats();

if (stats.total > 10000) {
  console.warn('Large number of orders, consider archiving');
}

if (cacheStats.age > 60000) {
  console.info('Cache is old, consider clearing');
}
```

## Constants Reference

### Order Status
- `STATUS.PENDING` - Order created, awaiting payment
- `STATUS.PAID` - Payment received and verified
- `STATUS.CANCELED` - Order canceled by user
- `STATUS.REJECTED` - Order rejected by admin
- `STATUS.EXPIRED` - Order expired without payment

### Payment Providers
- `PROVIDERS.PAYPAL` - PayPal payment
- `PROVIDERS.MANUAL` - Manual payment (Zelle, bank transfer, etc.)

### Audit Actions
- `AUDIT_ACTIONS.CREATED` - Order created
- `AUDIT_ACTIONS.UPDATED` - Order updated
- `AUDIT_ACTIONS.STATUS_CHANGED` - Status changed
- `AUDIT_ACTIONS.PAYMENT_RECEIVED` - Payment received
- `AUDIT_ACTIONS.EXPIRED` - Order expired
- `AUDIT_ACTIONS.CANCELED` - Order canceled
- `AUDIT_ACTIONS.DELETED` - Order deleted