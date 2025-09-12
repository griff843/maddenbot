# Staff Management Commands

## Overview

The staff management system provides commissioners with powerful tools to handle pending orders, payment approvals, and system administration. All commands require Commissioner role permissions.

## Core Commands

### `/pending list`
Show all open manual orders with interactive approval buttons.

**Parameters:**
- `filter` (optional): Filter by payment method
  - `all` - Show all methods (default)
  - `zelle` - Show only Zelle payments
  - `cashapp` - Show only Cash App payments  
  - `chime` - Show only Chime Pay Anyone payments
- `page` (optional): Page number (10 orders per page, default: 1)

**Features:**
- Paginated display (10 orders per page)
- Real-time status indicators
- Interactive buttons for bulk operations
- Filter by payment method
- Shows player, amount, item, and creation time

**Example Usage:**
```
/pending list
/pending list filter:zelle page:2
/pending list filter:cashapp
```

**Interactive Buttons:**
- `◀ Previous` / `Next ▶` - Navigate pages
- `🔄 Refresh` - Update display
- `✅ Approve All (X)` - Bulk approve all orders on current page
- `🧹 Sweep Expired` - Mark expired orders

---

### `/pending sweep`
Mark expired pending orders (24+ hours old) and notify users.

**Features:**
- Automatically finds orders older than 24 hours
- Marks them as EXPIRED status
- Sends notification DMs to affected users
- Shows summary of expired orders
- Comprehensive user notifications

**Example Usage:**
```
/pending sweep
```

**Output:**
- Number of expired orders
- List of recently expired orders (up to 5 shown)
- User notification status
- Timestamp of sweep operation

---

### `/pending details`
Show comprehensive information about a specific order.

**Parameters:**
- `order-id` (required): Order ID or memo code to view

**Features:**
- Complete order information
- Payment timeline with timestamps
- Uploaded receipt links
- Staff approval/rejection history
- Interactive action buttons
- Full audit trail

**Example Usage:**
```
/pending details order-id:JAX-QB90XF-1234
/pending details order-id:manual:JAX-QB90XF-1234
```

**Interactive Buttons (if applicable):**
- `✅ Approve Payment` - Approve the order
- `❌ Reject Payment` - Reject with reason modal
- `👁️ View Receipt` - Display uploaded receipts

---

### `/pending payments status`
Look up any order by PayPal ID, memo code, or order reference.

**Parameters:**
- `reference` (required): PayPal order ID, memo code, or any order reference

**Features:**
- Cross-system search capability
- Searches manual payment orders
- Searches transaction system  
- Searches PayPal order IDs
- Comprehensive order display
- Quick access to full details

**Example Usage:**
```
/pending payments status reference:JAX-QB90XF-1234
/pending payments status reference:PAYID-ABCDEF
/pending payments status reference:manual:JAX-QB90XF-1234
```

**Interactive Buttons:**
- `🔍 View Full Details` - Open detailed order view

---

### `/pending payments test`
Test PayPal integration and webhook processing (TEST_MODE only).

**Parameters:**
- `amount` (optional): Test amount in USD (default: 0.01, max: 1.00)

**Features:**
- Only available when `TEST_MODE=true`
- Creates sandbox PayPal order
- Generates test approval URL
- Tests webhook processing
- Validates integration flow
- No real money charged

**Example Usage:**
```
/pending payments test
/pending payments test amount:0.50
```

**Interactive Buttons:**
- `🔗 Open PayPal Sandbox` - Test payment flow
- `🔔 Test Webhook` - Simulate webhook processing

---

## Interactive Button System

### Approval Workflow Buttons

**Individual Order Buttons:**
- `✅ Approve Payment` - Approve single order
- `❌ Reject Payment` - Reject with reason (opens modal)
- `👁️ View Receipt` - Display uploaded receipts
- `👁️ View Details` - Full order information

**Bulk Operation Buttons:**
- `✅ Approve All (X)` - Approve all orders on current page
- `🧹 Sweep Expired` - Mark expired orders immediately

**Navigation Buttons:**
- `◀ Previous` - Go to previous page
- `Next ▶` - Go to next page  
- `🔄 Refresh` - Update current page
- `🔍 View Full Details` - Open detailed view

### Modal Interactions

**Rejection Modal:**
- Triggered by `❌ Reject Payment` button
- Requires rejection reason (500 char max)
- Automatically notifies player with reason
- Updates audit log

**Receipt Upload Modal:**
- For players uploading payment proof
- Supports receipt URL and transaction ID
- Optional notes field
- Triggers staff notifications

---

## Permission System

### Commissioner Role Validation
All staff commands require Commissioner permissions:

1. **Primary Check**: `COMMISSIONER_ROLE_ID` environment variable
2. **Fallback Check**: Role names containing:
   - "commissioner"
   - "admin" 
   - "staff"

### Error Messages
- Clear permission denied messages
- Guidance on required roles
- No sensitive information exposed

---

## Audit System

### Comprehensive Logging
Every staff action is logged:
- Payment approvals/rejections
- Order status changes
- Bulk operations
- Sweep operations
- Staff member identification
- Timestamps and reasons

### Audit Trail Display
- Recent activity in order details
- Action timestamps
- Staff member attribution
- Operation descriptions
- Historical context

---

## Status Management

### Order Status Flow
```
PENDING → PAID → VERIFIED
    ↓       ↓        ↓
EXPIRED  REJECTED  COMPLETED
    ↓       ↓
CANCELED CANCELED
```

### Status Indicators
- ⏳ `PENDING` - Awaiting payment (Orange)
- 💳 `PAID` - Receipt uploaded (Blue)  
- ✅ `VERIFIED` - Staff approved (Green)
- ❌ `REJECTED` - Staff rejected (Red)
- ⏰ `EXPIRED` - 24+ hours old (Gray)
- 🚫 `CANCELED` - User canceled (Light Gray)

---

## Notification System

### Player Notifications
Automatic DMs sent for:
- Payment approvals
- Payment rejections (with reason)
- Order expiration warnings
- Status updates

### Staff Notifications  
Channel posts for:
- New receipts uploaded
- Payment approval needed
- System alerts
- Bulk operation results

---

## Error Handling

### Robust Error Management
- Graceful failure handling
- Clear error messages
- Fallback options
- Logging and monitoring
- User-friendly feedback

### Common Error Scenarios
- Order not found
- Permission denied
- Invalid payment methods
- Network failures
- Database errors

---

## Integration Points

### Existing System Compatibility
- Works with current transaction system
- Integrates with manual payment service
- Compatible with existing role system
- Uses established audit patterns
- Follows Discord.js best practices

### File Structure
```
commands/
├── commissioner.js          # Main staff commands
handlers/
├── transaction-buttons.js   # Button interaction handlers
services/payments/
├── manual.js               # Manual payment service
data/
├── transaction-manager.js   # Transaction management
```

---

## Configuration

### Required Environment Variables
```bash
DISCORD_TOKEN=your_bot_token
GUILD_ID=your_guild_id
COMMISSIONER_ROLE_ID=your_commissioner_role_id
TEST_MODE=true  # Optional, for testing features
```

### Optional Configuration
```bash
# Manual payment method handles
MANUAL_ZELLE=your-zelle-email
MANUAL_CASHAPP=$your-cashtag
MANUAL_CHIME=$your-chime-handle
```

---

## Testing

### Test Script
Run the comprehensive test suite:
```bash
node scripts/test-staff-commands.js
```

### Manual Testing
1. Create test orders with different payment methods
2. Upload receipts for some orders
3. Test pagination with multiple orders
4. Verify permission checking
5. Test bulk operations
6. Validate notification system

### Test Mode Features
- PayPal sandbox integration
- Webhook testing
- No real payment processing
- Comprehensive logging
- Safe to test all features

---

## Best Practices

### For Commissioners
1. **Regular Sweeps**: Run `/pending sweep` daily
2. **Bulk Operations**: Use bulk approve for efficiency
3. **Clear Rejections**: Provide detailed rejection reasons
4. **Verify Receipts**: Check uploaded receipts carefully
5. **Monitor Activity**: Review audit trails regularly

### For System Administrators
1. **Role Management**: Ensure commissioner roles are properly assigned
2. **Environment**: Keep environment variables secure
3. **Monitoring**: Watch for errors in logs
4. **Backups**: Regular database backups
5. **Updates**: Keep dependencies updated

---

## Troubleshooting

### Common Issues

**Commands Not Working:**
- Check commissioner role assignment
- Verify environment variables
- Check bot permissions in Discord

**Orders Not Appearing:**
- Verify manual payment service is running
- Check file permissions for storage
- Review error logs

**Buttons Not Responding:**
- Check button handler registration
- Verify interaction permissions
- Review client event listeners

**Notifications Not Sending:**
- Check DM permissions
- Verify channel configurations
- Review notification service logs

### Support

For technical issues:
1. Check error logs in console
2. Run test script to verify setup
3. Review configuration settings
4. Check Discord bot permissions
5. Verify database connectivity

---

## Version History

### v1.0.0 - Initial Release
- Complete staff management command suite
- Interactive button system
- Comprehensive audit logging
- Permission validation
- Multi-system integration
- Test mode support
- Full documentation

### Future Enhancements
- Advanced filtering options
- Export functionality
- Scheduled operations
- Enhanced reporting
- Mobile-optimized displays
- Integration with additional payment methods