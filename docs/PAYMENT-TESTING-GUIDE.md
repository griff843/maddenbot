# Payment System Testing Guide

## Overview
The Madden Bot payment system supports two primary payment methods:
1. **PayPal** - Automated processing (requires credentials)
2. **Manual Payments** - Zelle, Cash App, Chime (manual verification)

## Testing Environment Setup

### 1. Environment Variables
Ensure your `.env` file has these configurations:

```env
# Test Mode (REQUIRED for testing)
TEST_MODE=true

# PayPal Settings (optional for testing)
PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=your_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_sandbox_secret

# Manual Payment Handles
MANUAL_ZELLE=your-zelle@email.com
MANUAL_CASHAPP=$yourcashtag
MANUAL_CHIME=$yourchimehandle
```

### 2. Bot Permissions
The bot needs these Discord permissions:
- Send Messages
- Embed Links
- Add Reactions
- Use Slash Commands

## Testing the Shop Command

### Step 1: Basic Shop Command
```
/shop buy item:QB_90_XF player:YourPlayerName
```

**Expected Result:**
- Bot displays order confirmation embed
- Shows item details, price, and player name
- Presents 4 payment method buttons:
  - 💚 PayPal (Auto)
  - 🟡 Zelle (Manual)
  - 🔵 Chime (Manual)
  - 🟢 Cash App (Manual)

### Step 2: Testing Manual Payments (Zelle/Cash App/Chime)

1. Click any manual payment button (Zelle, Chime, or Cash App)

**Expected Result:**
- Bot shows payment instructions embed with:
  - Payment amount
  - Unique memo code (format: `TEAM-ITEM-XXXX`)
  - Payment destination handle
  - Step-by-step instructions
  - Two buttons: "Upload Receipt" and "Cancel"

2. The memo code should be unique each time
3. Payment handle should match your `.env` configuration

### Step 3: Testing PayPal Integration

1. Click the PayPal button

**Expected Results:**

**If PayPal credentials ARE configured:**
- Bot creates PayPal order
- Shows PayPal checkout embed
- Provides "Pay with PayPal" link button
- Shows order ID

**If PayPal credentials are NOT configured:**
- Bot shows error message
- Suggests using manual payment methods
- This is EXPECTED in test mode without credentials

### Step 4: Testing Receipt Upload (Manual Payments)

After selecting a manual payment method:

1. Click "Upload Receipt" button

**Expected Result:**
- Bot should prompt for receipt attachment
- After upload, status changes to "Awaiting Verification"
- Commissioners get notified for approval

### Step 5: Testing Order Tracking

```
/my-purchases
```

**Expected Result:**
- Shows all your pending and completed orders
- Displays order status (Pending, Paid, Verified, etc.)
- Shows payment method and memo codes

## Common Test Scenarios

### Scenario 1: Complete Manual Payment Flow
1. `/shop buy item:QB_90_XF player:TestPlayer`
2. Click "Zelle (Manual)"
3. Note the memo code
4. Click "Upload Receipt"
5. Check order status with `/my-purchases`

### Scenario 2: Cancel Payment
1. Start any payment flow
2. Click "Cancel" button
3. Order should be cancelled
4. Verify with `/my-purchases`

### Scenario 3: Multiple Orders
1. Create multiple orders with different items
2. Each should have unique memo codes
3. All should appear in `/my-purchases`

## What to Verify

### ✅ Successful Tests:
- [ ] Shop command displays all payment buttons
- [ ] Manual payment methods show correct instructions
- [ ] Unique memo codes are generated
- [ ] Payment handles match `.env` configuration
- [ ] Cancel button works
- [ ] Orders appear in `/my-purchases`

### ⚠️ Expected Failures (Not Errors):
- PayPal without credentials shows error (EXPECTED)
- Missing environment variables use default test values

### ❌ Actual Errors to Report:
- Bot crashes when clicking buttons
- No response from commands
- Duplicate memo codes
- Missing embeds or buttons
- JavaScript errors in console

## Troubleshooting

### Bot Not Responding
1. Check bot is online
2. Verify bot has proper permissions
3. Check console for errors
4. Ensure TEST_MODE=true in `.env`

### Payment Buttons Not Working
1. Restart the bot
2. Check for JavaScript errors
3. Verify button handlers are registered

### PayPal Errors
- In test mode, PayPal errors are EXPECTED without real credentials
- Use manual payment methods for testing

## Commissioner Testing

For commissioners testing approval flow:

1. User completes manual payment
2. User uploads receipt
3. Check commissioner channel for notification
4. Use `/commissioner verify-payment` to approve
5. User's order status updates to "Verified"

## Production Readiness Checklist

Before going live:
- [ ] Set TEST_MODE=false
- [ ] Configure real PayPal credentials
- [ ] Set actual payment handles for manual methods
- [ ] Test with real money (small amount)
- [ ] Verify commissioner approval workflow
- [ ] Check audit logs are being created

## Support

If you encounter issues:
1. Check console logs
2. Verify `.env` configuration
3. Ensure all files are present
4. Check Discord bot permissions

Remember: In TEST_MODE, no real money is processed. All transactions are simulated.