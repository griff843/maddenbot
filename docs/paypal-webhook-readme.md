# PayPal Webhook Integration - Complete Implementation

## 🚀 Overview

This comprehensive PayPal webhook system provides secure, reliable payment processing with automatic order fulfillment for the Madden Bot Discord application. The system handles all PayPal payment states with full audit trails, error handling, and security measures.

## ✨ Features

### 🔒 Security First
- **PayPal Signature Verification** - Validates all incoming webhooks
- **Rate Limiting** - 1000 requests per 15-minute window
- **IP Whitelisting** - Only accepts webhooks from PayPal domains
- **HTTPS Required** - Production-ready SSL/TLS support
- **Request Validation** - Comprehensive payload verification

### 🎯 Event Processing
- **CHECKOUT.ORDER.APPROVED** → Capture order and mark as PAID
- **PAYMENT.CAPTURE.COMPLETED** → Mark order as PAID (alternative flow)
- **CHECKOUT.ORDER.CANCELLED** → Mark order as CANCELLED
- **PAYMENT.CAPTURE.DENIED** → Mark order as REJECTED
- **PAYMENT.CAPTURE.REFUNDED** → Log refund for manual processing

### 🛡️ Reliability Features
- **Idempotency Protection** - Prevents duplicate processing
- **Automatic Retries** - Handles transient failures gracefully
- **Comprehensive Logging** - Full audit trails for all events
- **Health Monitoring** - Built-in health check endpoints
- **Graceful Degradation** - Continues operation during partial failures

### 🔄 Integration Points
- **OrderStorage Service** - Atomic order updates with indexing
- **WalletService Integration** - Prize pool and balance management
- **Discord Fulfillment** - Automatic receipt generation
- **Audit Trail System** - Complete event tracking

## 📁 File Structure

```
routes/
├── paypal-webhook.js     # Main webhook handler with comprehensive processing
server.js                 # Express server with security middleware
scripts/
├── test-webhook.js       # Comprehensive testing utility
docs/
├── webhook-configuration.md  # Detailed configuration guide
├── paypal-webhook-readme.md  # This file
.env.example              # Updated with PayPal configuration
package.json              # Updated with new dependencies
index.js                  # Updated with webhook server integration
```

## 🛠️ Installation & Setup

### 1. Install Dependencies
```bash
npm install express @paypal/checkout-server-sdk express-rate-limit axios
```

### 2. Environment Configuration
Copy the PayPal configuration from `.env.example` to your `.env` file:

```bash
# PayPal API Configuration
PAYPAL_CLIENT_ID=your_paypal_client_id
PAYPAL_CLIENT_SECRET=your_paypal_client_secret
PAYPAL_MODE=sandbox  # or 'live' for production

# PayPal Webhook Configuration
PAYPAL_WEBHOOK_ID=your_webhook_id_from_paypal_developer_console

# Webhook Server Configuration
WEBHOOK_PORT=3000
WEBHOOK_HOST=0.0.0.0
```

### 3. PayPal Developer Console Setup
1. Create application at [PayPal Developer Console](https://developer.paypal.com/developer/applications/)
2. Configure webhook endpoint: `https://your-domain.com/webhooks/paypal`
3. Subscribe to these events:
   - `CHECKOUT.ORDER.APPROVED`
   - `PAYMENT.CAPTURE.COMPLETED`
   - `CHECKOUT.ORDER.CANCELLED`
   - `PAYMENT.CAPTURE.DENIED`
   - `PAYMENT.CAPTURE.REFUNDED`
4. Copy the Webhook ID to your environment variables

## 🚀 Quick Start

### Start the Complete System
```bash
npm start
```
This starts both the Discord bot and webhook server.

### Start Only Webhook Server
```bash
npm run webhook-server
```

### Test Webhook Functionality
```bash
npm run test-webhook
```

## 🧪 Testing

### Comprehensive Test Suite
The included test utility simulates all PayPal webhook events:

```bash
# Run all tests
npm run test-webhook

# Test specific events
node scripts/test-webhook.js approved
node scripts/test-webhook.js completed
node scripts/test-webhook.js cancelled
node scripts/test-webhook.js denied

# Test server health
node scripts/test-webhook.js health
```

### Test Output Example
```
🚀 Starting PayPal Webhook Tests
🎯 Target URL: http://localhost:3000/webhooks/paypal
============================================================

🏥 Testing webhook server health...
✅ Health Check: 200 OK

🧪 Testing webhook event: orderApproved
📅 Event Type: CHECKOUT.ORDER.APPROVED
✅ Status: 200 OK
⏱️  Response Time: 45ms

📊 TEST RESULTS SUMMARY
============================================================
✅ PASS orderApproved: HTTP 200
✅ PASS paymentCompleted: HTTP 200
✅ PASS orderCancelled: HTTP 200
✅ PASS paymentDenied: HTTP 200

🎉 All tests passed! Webhook system is working correctly.
```

## 🔍 Monitoring & Health Checks

### Health Check Endpoints
- `GET /health` - Server health status
- `GET /webhooks/paypal/health` - PayPal webhook health  
- `GET /stats` - Processing statistics

### Example Health Response
```json
{
  "status": "healthy",
  "timestamp": "2025-01-01T12:00:00.000Z",
  "uptime": 3600,
  "memory": {
    "rss": 45678592,
    "heapTotal": 20914176,
    "heapUsed": 18554688
  },
  "version": "1.0.0",
  "environment": "development",
  "testMode": true
}
```

## 📊 Processing Statistics
```json
{
  "processedEvents": 45,
  "cacheSize": 12,
  "eventTypes": {
    "completed": 30,
    "processing": 2,
    "failed": 1
  },
  "server": {
    "uptime": 7200,
    "timestamp": "2025-01-01T14:00:00.000Z"
  }
}
```

## 🔐 Security Implementation

### Signature Verification Process
1. **Extract Headers** - Parse PayPal signature headers
2. **Validate Timestamp** - Check transmission time (5min tolerance)
3. **Certificate Validation** - Verify PayPal certificate
4. **Signature Calculation** - Compute expected signature
5. **Comparison** - Secure signature comparison

### Rate Limiting Configuration
```javascript
const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 1000,                  // 1000 requests per window
  message: { error: 'Too many webhook requests' },
  keyGenerator: (req) => req.ip,
  skip: (req) => req.path.includes('/health')
});
```

### Security Headers Applied
```javascript
{
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'none'",
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()'
}
```

## 🔄 Event Processing Flow

### 1. Order Approved (`CHECKOUT.ORDER.APPROVED`)
```javascript
PayPal Order Approved
    ↓
Verify Webhook Signature
    ↓
Check for Duplicate Event
    ↓
Lookup Local Order by PayPal ID
    ↓
Update Order Status to PAID
    ↓
Trigger Fulfillment Process
    ↓
Update WalletService
    ↓
Generate Receipt in Discord
    ↓
Create Audit Trail Entry
    ↓
Return Success Response
```

### 2. Payment Completed (`PAYMENT.CAPTURE.COMPLETED`)
```javascript
PayPal Payment Captured
    ↓
Extract Order ID from Capture Data
    ↓
Follow Same Flow as Order Approved
    ↓
Additional: Store Capture Details
```

### 3. Error Handling Flow
```javascript
Webhook Received
    ↓
Is Signature Valid? → No → Return 401 Unauthorized
    ↓
Is Event Duplicate? → Yes → Return 200 OK (Idempotent)
    ↓
Process Event
    ↓
Processing Error? → Yes → Is Retryable?
    ├─ Yes → Return 500 with Retry-After
    └─ No → Return 400 Bad Request
    ↓
Return 200 Success
```

## 📈 Fulfillment Integration

### WalletService Integration
```javascript
await this.walletService.processPayment({
  userId: order.userId,
  orderId: order.uuid,
  amount: order.amount,
  itemKey: order.itemKey,
  teamId: order.teamId,
  method: 'paypal'
});
```

### Order Status Updates
```javascript
const updatedOrder = await this.orderStorage.updateOrder(
  localOrder.uuid,
  { 
    status: STATUS.PAID,
    paypal: {
      ...localOrder.paypal,
      capturedAt: new Date().toISOString(),
      captureId: captureData.id,
      captureDetails: captureData
    }
  },
  'webhook'
);
```

## 🚨 Error Handling

### Error Classifications

#### Retryable Errors (500 Response)
- Network timeouts
- Database connection issues
- Temporary service unavailability
- Order storage failures

#### Non-Retryable Errors (400 Response)
- Invalid webhook signature
- Malformed JSON payload
- Unknown event types
- Order not found (after verification)

### Error Response Format
```json
{
  "error": "Webhook processing failed",
  "eventId": "evt_1234567890",
  "processingTime": 150,
  "timestamp": "2025-01-01T12:00:00.000Z"
}
```

## 🔄 Idempotency Implementation

### Event Deduplication
- **Cache Duration**: 24 hours
- **Cache Size**: 1000 events maximum
- **Key**: PayPal event ID
- **Status Tracking**: processing, completed, failed

### Order State Protection
```javascript
// Check if already processed
if (localOrder.status === STATUS.PAID) {
  console.log(`Order already marked as paid: ${localOrder.uuid}`);
  return { message: 'Order already processed', orderId: localOrder.uuid };
}
```

## 📝 Audit Trail System

### Audit Entry Structure
```javascript
{
  action: 'PAYMENT_RECEIVED',
  timestamp: '2025-01-01T12:00:00.000Z',
  userId: 'webhook',
  details: {
    fulfilledAt: '2025-01-01T12:00:00.000Z',
    paypalOrderId: '5O190127TN364715T',
    captureId: '12345678901234567'
  }
}
```

### Audit Actions Tracked
- `CREATED` - Order created
- `UPDATED` - Order updated
- `STATUS_CHANGED` - Status transitions
- `PAYMENT_RECEIVED` - Payment processed
- `EXPIRED` - Order expired
- `CANCELED` - Order cancelled
- `DELETED` - Order deleted

## 🚀 Production Deployment

### SSL/TLS Requirements
PayPal requires HTTPS for webhook endpoints. Configure SSL certificates:

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;
    
    ssl_certificate /path/to/certificate.crt;
    ssl_certificate_key /path/to/private.key;
    
    location /webhooks/ {
        proxy_pass http://localhost:3000/webhooks/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Process Management
Use PM2 for production process management:

```json
{
  "name": "madden-bot",
  "script": "index.js",
  "instances": 1,
  "exec_mode": "cluster",
  "env": {
    "NODE_ENV": "production"
  },
  "error_file": "./logs/err.log",
  "out_file": "./logs/out.log",
  "log_file": "./logs/combined.log",
  "time": true
}
```

### Environment Variables for Production
```env
NODE_ENV=production
PAYPAL_MODE=live
PAYPAL_CLIENT_ID=live_client_id
PAYPAL_CLIENT_SECRET=live_client_secret
PAYPAL_WEBHOOK_ID=live_webhook_id
WEBHOOK_PORT=3000
WEBHOOK_HOST=127.0.0.1
```

## 🔧 Troubleshooting

### Common Issues & Solutions

#### 1. Invalid Signature Errors
**Problem**: `401 Unauthorized - Invalid signature`

**Solutions**:
- Verify `PAYPAL_WEBHOOK_ID` matches PayPal console
- Check webhook URL in PayPal developer console
- Ensure HTTPS in production
- Validate certificate download process

#### 2. Order Not Found Errors
**Problem**: `Local order not found for PayPal ID`

**Solutions**:
- Check order creation process
- Verify PayPal order ID format
- Review OrderStorage indexing
- Check order status transitions

#### 3. Rate Limiting Issues
**Problem**: `429 Too Many Requests`

**Solutions**:
- Review webhook frequency
- Check for webhook loops
- Adjust rate limiting configuration
- Monitor server resources

### Debug Mode
Enable comprehensive debugging:
```env
TEST_MODE=true
LOG_LEVEL=debug
SKIP_WEBHOOK_VERIFICATION=true  # Testing only!
```

### Manual Testing
Test webhook manually with curl:
```bash
curl -X POST http://localhost:3000/webhooks/paypal \
  -H "Content-Type: application/json" \
  -H "paypal-transmission-id: test-123" \
  -H "paypal-cert-id: test-cert" \
  -H "paypal-auth-algo: SHA256withRSA" \
  -H "paypal-transmission-time: $(date +%s)" \
  -H "paypal-transmission-sig: test-signature" \
  -d '{
    "event_type": "CHECKOUT.ORDER.APPROVED",
    "id": "test-event-123",
    "resource": {
      "id": "test-order-123",
      "status": "APPROVED"
    }
  }'
```

## 📞 Support

For webhook-related issues, provide:
1. **Event ID** from PayPal webhook
2. **Application logs** with timestamps
3. **PayPal console** configuration screenshots
4. **Test results** from the webhook test utility

## 🎉 Success Metrics

### Performance Targets
- **Processing Time**: < 500ms per webhook
- **Success Rate**: > 99.9%
- **Availability**: 24/7 with < 1min downtime
- **Error Recovery**: Automatic retry for transient failures

### Monitoring Alerts
- Failed webhook processing (> 5 failures/hour)
- High response times (> 1000ms average)
- Server health check failures
- Rate limiting triggers

---

## 🏆 Implementation Summary

✅ **Complete PayPal webhook system** with signature verification  
✅ **Comprehensive event processing** for all payment states  
✅ **Security-first approach** with rate limiting and validation  
✅ **Idempotency protection** against duplicate processing  
✅ **Full integration** with existing OrderStorage and WalletService  
✅ **Comprehensive testing suite** with automated validation  
✅ **Production-ready deployment** with SSL and monitoring  
✅ **Complete documentation** and troubleshooting guides  

The PayPal webhook system is now fully implemented and ready for production use! 🚀