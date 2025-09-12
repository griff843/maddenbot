# PayPal Orders API Integration

This document describes the PayPal Orders API v2 integration for the UNIT MAD Dev Shop bot.

## Files Created

- **`services/payments/paypal.js`** - Main PayPal service with Orders API v2 integration
- **`tests/paypal-service.test.js`** - Comprehensive test suite
- **`examples/paypal-integration-example.js`** - Integration examples and usage patterns

## Environment Variables

Required environment variables:

```env
PAYPAL_ENV=sandbox                          # or 'live' for production
PAYPAL_CLIENT_ID=your_client_id
PAYPAL_CLIENT_SECRET=your_client_secret
PAYPAL_WEBHOOK_ID=your_webhook_id           # Optional, for webhook verification
PUBLIC_BASE_URL=https://yourdomain.com      # For return/cancel URLs
```

## Key Features

### ✅ Order Management
- **`createOrder(params)`** - Create PayPal orders with custom_id correlation
- **`captureOrder(orderId)`** - Capture approved payments
- **`getOrderDetails(orderId)`** - Fetch order information

### ✅ Security & Verification
- **`verifyWebhook(headers, body)`** - Signature verification for webhooks
- Client credentials authentication
- Environment-based endpoint switching (sandbox/live)

### ✅ Dev Shop Integration
- Custom_id format: `${userId}|${itemKey}|${nonce}` for correlation
- USD currency support
- Brand name: "UNIT MAD Dev Shop"
- Immediate capture intent for dev shop purchases

### ✅ Error Handling
- Comprehensive try-catch blocks with context logging
- PayPal API error response parsing
- Network timeout handling (30s)
- TEST_MODE logging for debugging

## Usage Example

```javascript
const PayPalService = require('./services/payments/paypal');

// Create order for dev shop purchase
const orderResult = await PayPalService.createOrder({
  userId: '123456789',
  teamId: 'T1_CHIEFS', 
  itemKey: 'XF_95',
  amount: 25,
  description: '95 X-Factor'
});

// User approves payment at orderResult.approveUrl

// Capture payment after approval
const captureResult = await PayPalService.captureOrder(orderResult.orderId);

// Verify webhook
const verification = await PayPalService.verifyWebhook(headers, body);
```

## Integration Pattern

1. **Order Creation** - Generate PayPal order when user initiates purchase
2. **User Approval** - Direct user to PayPal approval URL
3. **Webhook Processing** - Handle payment confirmation via webhooks
4. **Order Completion** - Update bot data and create receipts

## Testing

Run the test suite:

```bash
node tests/paypal-service.test.js
```

The test suite validates:
- Service initialization
- Custom ID parsing
- Order validation
- Nonce generation
- Webhook verification setup
- Error handling patterns
- Dev shop integration scenarios
- Webhook event processing

## Security Notes

- Webhook signature verification prevents fraudulent payment notifications
- Custom_id correlation ensures payments are attributed correctly
- Environment separation (sandbox/live) for testing
- Secure client credentials authentication
- Request timeouts prevent hanging connections

## Bot Integration Points

The PayPal service integrates with existing bot patterns:
- **WalletService** - For prize pool contributions and receipts
- **DevShopService** - For item validation and pricing
- **Storage** - For persistent order tracking
- **Config** - For TEST_MODE and channel configuration

See `examples/paypal-integration-example.js` for complete integration patterns.