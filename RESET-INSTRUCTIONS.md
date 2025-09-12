# 🔄 TEST DATA RESET INSTRUCTIONS

## When to Use This Reset
- **After comprehensive testing is complete**
- **Before going live with the bot**
- **When test data has affected production values**

## What Gets Reset

### ✅ User Data
- griff843's wallet balance reset to starting amount
- griff843's purchase history cleared
- Test user accounts removed
- Transaction logs cleared

### ✅ Team Data  
- All team ownership cleared
- Team prices reset to tier defaults
- Teams become available for claiming

### ✅ Financial Data
- Prize pool reset to $0 (or desired starting amount)
- All purchase records cleared
- Pending payment orders cleared
- Audit logs reset

### ✅ System State
- Pending team claims cancelled
- Active payment deadlines cleared
- Bid wars reset (if any active)
- Commissioner approval queue cleared

## How to Run Reset

### Method 1: Automated Script (Recommended)
```bash
cd C:\Users\griff\OneDrive\Desktop\madden-bot
node scripts/reset-test-data.js
```

### Method 2: Manual Reset (If script fails)
1. Stop the bot
2. Backup current `/storage` folder
3. Delete or clear these files:
   - `storage/purchases.json`
   - `storage/pending-orders.json` 
   - `storage/orders.json`
   - `storage/manual-orders.json`
   - `storage/pending-claims.json`
   - `storage/bid-payment-deadlines.json`
4. Edit `storage/users.json`:
   - Reset griff843 wallet to desired amount
   - Clear griff843 purchase history
5. Edit `storage/teams.json`:
   - Remove all `owner`, `ownerId`, `claimedAt`, `paidAt` fields
6. Edit `storage/prizepool.json`:
   - Reset total to $0
7. Restart bot

## Post-Reset Verification

### ✅ Check These Items:
1. **griff843's wallet** shows correct starting balance
2. **Team ownership** - all teams show as available
3. **Prize pool** shows $0 or desired starting amount  
4. **No pending claims** in system
5. **Bot restart** clears any in-memory timers
6. **Test one claim** to verify system works

### ✅ Quick Test After Reset:
1. Use `/team store` - verify all teams show as available
2. Use `/team claim [team]` - verify claim process works
3. Cancel the test claim to avoid affecting data again

## Important Notes

⚠️ **BACKUP CREATED**: Script automatically creates backup before reset  
⚠️ **BOT RESTART REQUIRED**: Restart bot after reset to clear timers  
⚠️ **VERIFY PRICING**: Double-check team prices match your tier structure  
⚠️ **ONE-TIME USE**: Only run this once after testing is complete  

## If Reset Fails

1. **Stop the bot immediately**
2. **Restore from backup** (created in `/backups/pre-reset-[timestamp]`)
3. **Contact developer** for manual intervention
4. **Do not run commands** until data is verified

## Ready for Live Operation

After successful reset:
- ✅ All test data cleared
- ✅ System in clean state  
- ✅ Bot ready for real users
- ✅ No test artifacts remaining

**The bot is now ready for live operation!**