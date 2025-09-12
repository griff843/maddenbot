# Shop.js Discord Interaction Fixes

## Summary
Fixed critical Discord.js interaction errors in the shop command that were causing "InteractionAlreadyReplied" exceptions and missing button handlers.

## Problems Fixed

### 1. InteractionAlreadyReplied Error for Modal Interactions ✅
**Problem**: The `handleButtonInteraction` method always called `deferReply()` first, then tried to show modals, which fails because deferred interactions can't show modals.

**Solution**: Added conditional defer logic:
```javascript
// Check if this button will need a modal - DON'T defer for these
const needsModal = interaction.customId.startsWith('shop_quick_buy_');
const isQuickBuy = needsModal && interaction.customId.replace('shop_quick_buy_', '');

let requiresPlayer = false;
if (isQuickBuy) {
  requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(isQuickBuy);
}

// Only defer if we're NOT going to show a modal
if (!needsModal || !requiresPlayer) {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: 64 });
  }
}
```

### 2. Missing Payment Method Button Handlers ✅
**Problem**: Buttons for `manual_zelle_`, `manual_cashapp_`, `manual_chime_`, and `paypal_checkout_` had no handlers.

**Solution**: Added comprehensive payment method handling:
- `handlePaymentMethodSelection()` - Parses payment method from button ID and processes accordingly
- `processPayPalPayment()` - Handles PayPal checkout flow
- `processManualPayment()` - Handles manual payment methods with instructions
- Fixed button ID recognition in main handler

### 3. Missing submit_payment_ and view_transaction_ Button Handlers ✅
**Problem**: Receipt upload and transaction view buttons had no handlers.

**Solution**: Added handlers:
- `handlePaymentProofSubmission()` - Shows instructions for uploading payment proof
- `handleViewTransaction()` - Displays order details and status
- `handleCancelPayment()` - Handles payment cancellation

### 4. Order Context Parsing Issues ✅
**Problem**: Item keys containing underscores (like `ROUTE_TECH_OR_ONE_STEP`) broke the context parsing logic.

**Solution**: Implemented reverse parsing:
```javascript
// Parse from the end: userId (last), playerName (second-to-last), quantity (third-to-last)
const originalUserId = contextParts[contextParts.length - 1];
const encodedPlayerName = contextParts[contextParts.length - 2];
const quantity = parseInt(contextParts[contextParts.length - 3]) || 1;
// itemKey is everything between SHOP and the last 3 parts, joined with underscores
const itemKey = contextParts.slice(1, contextParts.length - 3).join('_');
```

## Key Changes

### Button ID Recognition
Extended the handler to recognize all payment-related button patterns:
```javascript
if (!interaction.customId.startsWith('shop_') && 
    !interaction.customId.startsWith('manual_') &&
    !interaction.customId.startsWith('paypal_checkout_') &&
    !interaction.customId.startsWith('submit_payment_') &&
    !interaction.customId.startsWith('view_transaction_') &&
    !interaction.customId.startsWith('cancel_payment_')) return;
```

### Payment Method Integration
Added proper imports and constants usage:
```javascript
const { MANUAL_PAYMENT_METHODS } = require('../services/payments/manual');

// Usage in parsing:
if (interaction.customId.startsWith('manual_zelle_')) {
  paymentMethod = MANUAL_PAYMENT_METHODS.ZELLE;
  // ...
}
```

### Error Handling Improvements
Enhanced error handling to work with both deferred and non-deferred interactions:
```javascript
const errorMessage = { content: '❌ Error message' };
if (interaction.deferred) {
  await interaction.editReply(errorMessage);
} else if (!interaction.replied) {
  await interaction.reply({ ...errorMessage, flags: 64 });
}
```

## Testing
Created comprehensive test suite (`tests/shop-interaction-test.js`) that validates:
- ✅ Defer logic prevents modal conflicts
- ✅ Payment method parsing works correctly
- ✅ Complex item keys with underscores parse properly
- ✅ All button patterns are recognized

## Test Results
```
📊 Test Results:
   ✅ Passed: 9
   ❌ Failed: 0
   📈 Success Rate: 100%
```

## Benefits
1. **No More InteractionAlreadyReplied Errors** - Smart defer logic prevents conflicts
2. **Complete Payment Flow** - All payment methods now have proper handlers
3. **Better User Experience** - Users can upload receipts and view transaction status
4. **Robust Parsing** - Handles complex item keys with multiple underscores
5. **Comprehensive Error Handling** - Graceful error messages in all scenarios

## Files Modified
- `commands/shop.js` - Main fixes
- `tests/shop-interaction-test.js` - Test suite (new)
- `docs/SHOP-INTERACTION-FIXES.md` - Documentation (this file)

The shop command should now handle all button interactions without errors and provide a complete payment experience for users.