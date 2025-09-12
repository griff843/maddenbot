# PayPal Webhook Configuration Guide

## Overview

The PayPal webhook system processes payment notifications from PayPal to automatically update order statuses and trigger fulfillment processes. This guide covers setup, configuration, and testing.

## Environment Variables

Add these environment variables to your `.env` file:

### Required PayPal Configuration

```env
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

### Optional Configuration

```env
# Security & Testing
SKIP_WEBHOOK_VERIFICATION=true  # Only for testing - NEVER in production
NODE_ENV=development            # Set to 'production' for production

# Logging
LOG_LEVEL=info                  # debug, info, warn, error
```

## PayPal Developer Console Setup

1. **Create PayPal App**
   - Go to [PayPal Developer Console](https://developer.paypal.com/developer/applications/)
   - Create new application
   - Copy Client ID and Client Secret

2. **Configure Webhooks**
   - In your PayPal app, go to "Webhooks"
   - Add webhook URL: `https://your-domain.com/webhooks/paypal`
   - Select these event types:
     - `CHECKOUT.ORDER.APPROVED`
     - `PAYMENT.CAPTURE.COMPLETED`
     - `CHECKOUT.ORDER.CANCELLED`
     - `PAYMENT.CAPTURE.DENIED`
     - `PAYMENT.CAPTURE.REFUNDED`

3. **Get Webhook ID**
   - After creating the webhook, copy the Webhook ID
   - Set it as `PAYPAL_WEBHOOK_ID` in your environment

## Webhook Events Handled

### CHECKOUT.ORDER.APPROVED
- **Trigger**: Customer approves PayPal payment
- **Action**: Mark order as PAID, trigger fulfillment
- **Response**: 200 OK with processing details

### PAYMENT.CAPTURE.COMPLETED
- **Trigger**: PayPal captures payment successfully
- **Action**: Mark order as PAID, trigger fulfillment
- **Response**: 200 OK with processing details

### CHECKOUT.ORDER.CANCELLED
- **Trigger**: Customer or PayPal cancels order
- **Action**: Mark order as CANCELLED
- **Response**: 200 OK with cancellation details

### PAYMENT.CAPTURE.DENIED
- **Trigger**: PayPal denies payment capture
- **Action**: Mark order as REJECTED
- **Response**: 200 OK with denial details

### PAYMENT.CAPTURE.REFUNDED
- **Trigger**: Payment is refunded
- **Action**: Log refund for manual processing
- **Response**: 200 OK with refund details

## Security Features

### Signature Verification
- Validates PayPal webhook signatures
- Uses PayPal certificates for verification
- Prevents spoofed webhook attacks

### Rate Limiting
- 1000 requests per 15-minute window per IP
- Protects against DDoS attacks
- Configurable limits

### Request Validation
- Validates JSON payload structure
- Checks transmission timestamps
- Prevents replay attacks

### IP Whitelisting
- Accepts webhooks only from PayPal IPs
- CORS configured for PayPal domains
- Blocks unauthorized sources

## Idempotency Protection

### Duplicate Detection
- Tracks processed event IDs for 24 hours
- Prevents double-processing of webhooks
- Returns 200 OK for duplicates

### Order State Validation
- Checks current order status before updates
- Prevents invalid state transitions
- Maintains data consistency

### Transaction Safety
- Atomic order updates
- Rollback on processing failures
- Comprehensive audit trails

## Error Handling

### Retryable Errors (500 Response)
- Network timeouts
- Temporary service unavailability
- Database connection issues

### Non-Retryable Errors (400 Response)
- Invalid webhook signature
- Malformed JSON payload
- Unknown event types

### Error Responses
```json
{
  "error": "Error description",
  "eventId": "webhook_event_id",
  "timestamp": "2025-01-01T12:00:00.000Z",
  "processingTime": 150
}
```

## Monitoring & Logging

### Health Check Endpoints

- `GET /health` - Server health status
- `GET /webhooks/paypal/health` - PayPal webhook health
- `GET /stats` - Processing statistics

### Log Levels

**INFO**: Normal processing events
```
[PayPal Webhook] Received event: CHECKOUT.ORDER.APPROVED (evt_123)
[PayPal Webhook] Successfully processed CHECKOUT.ORDER.APPROVED in 150ms
```

**ERROR**: Processing failures
```
[PayPal Webhook] Processing error: Order not found for PayPal ID: 123
[PayPal Webhook] Invalid signature for event: evt_123
```

**DEBUG**: Detailed processing info (test mode only)
```json
{
  "eventType": "CHECKOUT.ORDER.APPROVED",
  "eventId": "evt_123",
  "paypalOrderId": "5O190127TN364715T",
  "localOrderId": "uuid-123",
  "processingSteps": ["signature_verified", "order_found", "status_updated", "fulfilled"]
}
```

## Testing

### Local Testing
1. Start the application: `npm start`
2. Use ngrok to expose localhost: `ngrok http 3000`
3. Update PayPal webhook URL to ngrok URL
4. Make test payments to trigger webhooks

### Test Mode Features
- Detailed request/response logging
- Signature verification bypass option
- Mock event processing
- Extended debugging information

### Webhook Simulator
Use the included test script to simulate webhook events:

```bash
node scripts/test-webhook.js
```

## Production Deployment

### SSL/TLS Requirements
- PayPal requires HTTPS for webhooks
- Use valid SSL certificates
- Configure proper security headers

### Reverse Proxy Configuration
Example Nginx configuration:
```nginx
location /webhooks/ {
    proxy_pass http://localhost:3000/webhooks/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Process Management
- Use PM2 or similar for process management
- Configure automatic restarts
- Set up monitoring and alerts

## Troubleshooting

### Common Issues

1. **Invalid Signature Errors**
   - Verify `PAYPAL_WEBHOOK_ID` matches PayPal console
   - Check webhook URL in PayPal console
   - Ensure HTTPS in production

2. **Order Not Found Errors**
   - Verify PayPal order ID format
   - Check order storage system
   - Validate order creation process

3. **Rate Limiting**
   - Monitor webhook frequency
   - Adjust rate limits if needed
   - Check for webhook loops

### Debug Mode

Enable debug logging:
```env
TEST_MODE=true
LOG_LEVEL=debug
```

### Webhook Verification

Test webhook endpoint manually:
```bash
curl -X POST http://localhost:3000/webhooks/paypal \
  -H "Content-Type: application/json" \
  -H "paypal-transmission-id: test-123" \
  -H "paypal-cert-id: test-cert" \
  -H "paypal-auth-algo: SHA256withRSA" \
  -H "paypal-transmission-time: $(date +%s)" \
  -H "paypal-transmission-sig: test-signature" \
  -d '{"event_type":"CHECKOUT.ORDER.APPROVED","id":"test-event"}'
```

## Support

For webhook-related issues:
1. Check application logs
2. Verify PayPal developer console configuration
3. Test with webhook simulator
4. Review PayPal webhook documentation

Contact support with:
- Event ID from PayPal webhook
- Application logs around the time of issue
- PayPal developer console configuration screenshots