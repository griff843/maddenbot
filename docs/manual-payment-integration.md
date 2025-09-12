# Manual Payment Service Integration Guide

## Overview

The Manual Payment Service provides a complete workflow for handling Zelle, Chime "Pay Anyone", and Cash App P2P payments with unique memo codes, receipt uploads, and staff approval workflows.

## Key Features

- **Unique Memo Codes**: Format `TEAM-ITEM-XXXX` (e.g., `JAX-QB90XF-4821`)
- **24-Hour Expiration**: Orders automatically expire if not completed
- **Receipt Management**: Upload and track payment receipts
- **Staff Approval Workflow**: Commissioner approval system
- **Discord Integration**: Full button/modal interaction support
- **Audit Trail**: Complete logging of all order changes
- **Security**: URL validation, collision detection, user verification

## Environment Variables

```env
# Manual Payment Handles
MANUAL_ZELLE=your-zelle@email.com
MANUAL_CHIME=$your-chime-handle  
MANUAL_CASHAPP=$your-cashapp-handle
TEST_MODE=true
```

## Basic Usage

### 1. Creating a Manual Payment Order

```javascript
const { ManualPaymentService, MANUAL_PAYMENT_METHODS } = require('./services/payments/manual.js');

const manualPaymentService = new ManualPaymentService();

// Create order
const order = await manualPaymentService.createManualOrder({
  userId: interaction.user.id,
  teamId: 'Jaguars',
  itemKey: 'QB90XF',
  player: 'Trevor Lawrence',
  amount: 25.00,
  method: MANUAL_PAYMENT_METHODS.ZELLE
});

// Generate payment instructions
const instructionsEmbed = manualPaymentService.getPaymentInstructions(
  MANUAL_PAYMENT_METHODS.ZELLE,
  25.00,
  order.memoCode
);

// Create action buttons
const buttons = manualPaymentService.createOrderButtons(order.id, order.status);

await interaction.reply({
  embeds: [instructionsEmbed],
  components: [buttons],
  ephemeral: true
});
```

### 2. Integration with Existing Commands

Add to your existing shop/team commands:

```javascript
// In your team claim command:
if (paymentMethod === 'manual-zelle') {
  const manualOrder = await manualPaymentService.createManualOrder({
    userId: interaction.user.id,
    teamId: teamName,
    itemKey: 'TEAM_CLAIM',
    player: `${teamName} Team`,
    amount: teamPrice,
    method: MANUAL_PAYMENT_METHODS.ZELLE
  });

  const instructions = manualPaymentService.getPaymentInstructions(
    MANUAL_PAYMENT_METHODS.ZELLE,
    teamPrice,
    manualOrder.memoCode
  );

  const buttons = manualPaymentService.createOrderButtons(manualOrder.id, manualOrder.status);

  return await interaction.reply({
    embeds: [instructions],
    components: [buttons],
    ephemeral: true
  });
}
```

### 3. Commissioner Commands

```javascript
// Get pending approvals
const pendingOrders = await manualPaymentService.getPendingApprovals();

// Approve payment
await manualPaymentService.approvePayment(orderId, commissionerId, 'Verified valid payment');

// Reject payment  
await manualPaymentService.rejectPayment(orderId, commissionerId, 'Invalid receipt provided');

// Get order statistics
const stats = await manualPaymentService.getOrderStats();
```

## Order Status Flow

```
PENDING -> PAID -> VERIFIED -> [Integration with existing transaction system]
     |         |
     v         v
  EXPIRED   REJECTED
     |         |
     v         v
  CANCELED   [User resubmits]
```

## Button Interaction Handlers

The service automatically handles these button interactions:

- `manual_upload_{orderId}` - Opens receipt upload modal
- `manual_cancel_{orderId}` - Cancels the order
- `manual_view_{orderId}` - Views order details
- `manual_approve_{orderId}` - Staff approves payment
- `manual_reject_{orderId}` - Staff rejects payment
- `manual_view_receipt_{orderId}` - Views uploaded receipts

## Modal Handlers

- `manual_receipt_{orderId}` - Receipt upload form
- `manual_reject_reason_{orderId}` - Rejection reason form

## Security Features

### Memo Code Collision Detection
- Attempts up to 100 unique codes before fallback
- Uses UUID as fallback to guarantee uniqueness
- Logs all generation attempts in TEST_MODE

### URL Validation
```javascript
// Validates receipt URLs
if (!manualPaymentService.isValidUrl(receiptUrl)) {
  throw new Error('Invalid receipt URL provided');
}
```

### User Verification
```javascript
// All actions verify user ownership
if (order.userId !== interaction.user.id) {
  throw new Error('Access denied');
}
```

## Order Schema

```javascript
{
  "id": "manual:JAX-QB90XF-4821",
  "provider": "manual",
  "method": "zelle|cashapp|chime",
  "memoCode": "JAX-QB90XF-4821",
  "status": "PENDING|PAID|REJECTED|EXPIRED|CANCELED",
  "userId": "123456789",
  "teamId": "Jaguars", 
  "itemKey": "QB90XF",
  "player": "Trevor Lawrence",
  "amount": 25,
  "attachments": [
    {
      "url": "https://example.com/receipt.png",
      "uploadedAt": "2025-01-09T10:30:00.000Z",
      "type": "receipt"
    }
  ],
  "createdAt": "2025-01-09T10:00:00.000Z",
  "expiresAt": "2025-01-10T10:00:00.000Z",
  "updatedAt": "2025-01-09T10:30:00.000Z",
  "approvedBy": "commissioner123",
  "rejectedReason": null,
  "transactionId": "TX123456789"
}
```

## Discord Embed Examples

### Payment Instructions Embed
```
💳 Manual Payment — Pending

💰 Payment Details
Amount: $25.00
Method: Zelle  
Memo Code: JAX-QB90XF-4821

📱 Zelle Instructions
Send to: your-zelle@email.com
Amount: $25.00
IMPORTANT: Include memo code JAX-QB90XF-4821 in the payment description/note

📋 How to Pay
Send payment via Zelle to the provided email/phone number
• Use the memo field to include your memo code
• Screenshot the payment confirmation

📤 After Payment
1. Take a screenshot of your payment confirmation
2. Click "Upload Receipt" below to submit proof
3. Staff will review and approve your payment  
4. Your purchase will be processed once approved

⏰ Important
This payment window expires in 24 hours. Orders expire automatically if not completed.

🔍 Staff approval required • Manual payment system
```

## Error Handling

```javascript
try {
  const order = await manualPaymentService.createManualOrder(orderData);
  // Handle success
} catch (error) {
  if (error.message.includes('Invalid payment method')) {
    // Handle invalid method
  } else if (error.message.includes('not configured')) {
    // Handle missing configuration
  } else {
    // Handle other errors
  }
}
```

## Background Tasks

The service automatically runs cleanup tasks:

```javascript
// Expires old orders (runs hourly)
setInterval(async () => {
  const expiredCount = await manualPaymentService.expireOldOrders();
  if (expiredCount > 0) {
    console.log(`Expired ${expiredCount} manual payment orders`);
  }
}, 60 * 60 * 1000);
```

## Integration with Transaction Manager

To integrate approved manual payments with your existing transaction system:

```javascript
// When manual payment is approved
const manualOrder = await manualPaymentService.getManualOrder(orderId);

if (manualOrder.status === 'VERIFIED') {
  // Create regular transaction for implementation
  const transaction = await transactionManager.createTransaction({
    userId: manualOrder.userId,
    username: interaction.user.username,
    type: TRANSACTION_TYPES.TEAM_PURCHASE,
    itemKey: manualOrder.itemKey,
    itemLabel: manualOrder.player,
    price: manualOrder.amount,
    teamId: manualOrder.teamId,
    playerName: manualOrder.player
  });

  // Mark as payment verified since manual payment was approved
  await transactionManager.updateTransactionStatus(
    transaction.id,
    TRANSACTION_STATUS.PAYMENT_VERIFIED,
    manualOrder.approvedBy,
    `Manual payment approved: ${manualOrder.memoCode}`
  );
}
```

## Testing

Run the test script to verify integration:

```bash
node test-manual-payments.js
```

## File Structure

```
services/payments/
├── manual.js                 # Main manual payment service
└── README.md                 # This documentation

handlers/
└── transaction-buttons.js    # Updated with manual payment handlers

docs/
└── manual-payment-integration.md  # Integration guide

storage/
├── manual-orders.json        # Order storage
└── manual-audit-log.json     # Audit trail
```

## Support

- All manual payment operations are logged in TEST_MODE
- Comprehensive error messages with specific guidance
- Full audit trail for troubleshooting
- Automatic cleanup and maintenance tasks