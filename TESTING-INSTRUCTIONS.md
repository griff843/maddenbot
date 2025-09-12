# 🚀 MADDEN LEAGUE PAYMENT SYSTEM TESTING GUIDE

## ✅ SYSTEM STATUS
- **Backup Created**: Full system backup completed
- **Mode**: TEST_MODE=true (safe testing environment)
- **Dependencies**: All payment system dependencies installed
- **Rollback**: Available via `node scripts/backup-system.js rollback`

## 🔧 BEFORE YOU START

**IMPORTANT: Check Your Discord Credentials**

Your current `.env` file has test credentials. For actual testing, you need:

```env
# Replace with your REAL Discord bot credentials
DISCORD_TOKEN=your_actual_bot_token_here
CLIENT_ID=your_actual_client_id_here
GUILD_ID=your_guild_id_here

# Keep these test values for safe payment testing
TEST_MODE=true
PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=test_client_id_for_validation
PAYPAL_CLIENT_SECRET=test_client_secret_for_validation
```

## 🎮 TESTING SCENARIOS

### TEST 1: PayPal Checkout Flow ✅
**Expected**: Payment selection → PayPal order creation → approval flow

1. **Command**: `/shop buy item:QB_90_XF player:Trevor Lawrence`
2. **Action**: Click `"PayPal (Auto)"` button
3. **Expected Result**: 
   - PayPal approval URL link button appears
   - Order created in TEST_MODE (no actual payment)
   - Console shows PayPal order creation logs

### TEST 2: Manual Payment (Zelle) ✅
**Expected**: Manual order creation → memo code → receipt upload

1. **Command**: `/shop buy item:SPEED player:Your WR Name`
2. **Action**: Click `"Zelle (Manual)"` button  
3. **Expected Result**: 
   - Memo code display (format: `TEAM-SPEED-XXXX`)
   - Payment instructions with test Zelle address
4. **Action**: Click `"Upload Receipt"` button
5. **Expected Result**: Modal opens for receipt upload

### TEST 3: Staff Management (Commissioner Only) ✅
**Expected**: Commissioner tools for order management

1. **Command**: `/pending list`
2. **Expected Result**: List of pending manual orders
3. **Action**: Click `"Approve"` button on test order
4. **Expected Result**: 
   - Order fulfillment triggered
   - Receipt posted to #receipts channel
   - Prize pool updated

### TEST 4: Error Handling ✅
**Expected**: Graceful error handling for edge cases

1. **Command**: `/shop buy item:INVALID_ITEM player:Test`
2. **Expected Result**: Clear error message about invalid item
3. **Command**: `/shop buy` with insufficient caps
4. **Expected Result**: Cap validation error with explanation

## 📋 VERIFICATION CHECKLIST

During testing, verify these behaviors:

- [ ] **Payment Method Buttons**: Display correctly in ephemeral response
- [ ] **PayPal Orders**: Create successfully (TEST_MODE - no charges)
- [ ] **Manual Orders**: Generate unique memo codes 
- [ ] **Receipt Uploads**: Modal opens and accepts input
- [ ] **Staff Approvals**: Buttons work for commissioners
- [ ] **Error Messages**: Clear and helpful feedback
- [ ] **Interactions**: All buttons and modals respond promptly
- [ ] **Logging**: Console shows detailed TEST_MODE logs
- [ ] **Storage**: Orders saved to `storage/orders.json`
- [ ] **Fulfillment**: Receipts post to correct channels

## 🚨 SAFETY FEATURES

### TEST_MODE Protection
- ✅ **No Real Payments**: PayPal sandbox mode only
- ✅ **Mock Data**: Test orders don't affect real league data
- ✅ **Verbose Logging**: Detailed console output for debugging
- ✅ **Safe Fulfillment**: Test receipts and prize pool updates

### Rollback Capability
If anything goes wrong:
```bash
node scripts/backup-system.js rollback
```
This instantly restores:
- All storage files (prizepool.json, orders.json, etc.)
- Environment configuration
- Git state
- Complete pre-testing data

## 🎯 WHAT TO EXPECT

### Successful PayPal Test:
```
✅ PayPal order created: ORDER-123ABC
✅ Approval URL generated: https://sandbox.paypal.com/...
✅ Order stored with status: PENDING
```

### Successful Manual Payment:
```
✅ Manual order created: JAX-QB90XF-4821
✅ Memo code generated: JAX-QB90XF-4821
✅ Payment instructions displayed
```

### Successful Staff Approval:
```
✅ Order approved by commissioner
✅ Receipt posted to #receipts
✅ Prize pool updated: +$25.00
✅ User notified of successful fulfillment
```

## 🔄 QUICK COMMANDS

```bash
# Start the bot
npm start

# View available backups
node scripts/backup-system.js list

# Rollback if needed
node scripts/backup-system.js rollback

# Test webhook (if webhook server running)
npm run test-webhook
```

## 📊 EXPECTED OUTPUTS

### Console Logs (TEST_MODE):
- Payment service initialization
- Order creation details
- Webhook event simulation
- Fulfillment pipeline processing
- Security validation results

### Discord Channels:
- **Ephemeral Responses**: Payment method selection, order details
- **#receipts**: Fulfilled order receipts (if approved)
- **#pot-totals**: Prize pool updates (if applicable)

## ⚠️ TROUBLESHOOTING

**Bot Won't Start**: Check Discord token in `.env`
**Commands Not Found**: Run `npm run deploy` to register commands  
**Payment Buttons Don't Work**: Check console for errors
**No Receipts Generated**: Verify channel IDs in config
**Rollback Needed**: Use backup system immediately

---

## 🚀 READY TO TEST!

1. **Update `.env`** with your real Discord credentials
2. **Deploy commands** if needed: `npm run deploy`
3. **Start bot**: `npm start`
4. **Join Discord** and run test commands
5. **Follow scenarios** above in order
6. **Use rollback** if anything goes wrong

**Happy Testing!** 🎉