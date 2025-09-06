# Discord Bot Troubleshooting Guide

## Common Command Failures and Solutions

### 1. "Interaction Failed" Errors

**Symptoms**: Commands appear in Discord but fail when executed
**Causes**: 
- Bot permissions insufficient
- Environment variables missing
- Discord API temporary issues

**Solutions**:
1. Check bot permissions in server settings
2. Verify all environment variables are set
3. Re-run `node deploy-commands.js`
4. Restart the bot

### 2. Commands Not Appearing in Discord

**Symptoms**: Slash commands don't show up when typing `/`
**Causes**: 
- Commands not deployed
- Bot not in server
- Permission issues

**Solutions**:
1. Run `node deploy-commands.js`
2. Kick and re-invite bot with proper permissions
3. Check Discord developer portal settings

### 3. Button Interactions Failing

**Symptoms**: Buttons don't respond when clicked
**Causes**:
- Interaction expired (15+ minutes old)
- Multiple rapid clicks
- Network connectivity

**Solutions**:
1. Use fresh command interactions
2. Wait between button clicks
3. Check network connection

### 4. Permission Errors

**Symptoms**: "Only commissioners can..." messages
**Causes**:
- COMMISSIONER_ROLE_ID not set correctly
- User doesn't have the role
- Role hierarchy issues

**Solutions**:
1. Verify COMMISSIONER_ROLE_ID in .env file
2. Check user has correct role
3. Ensure bot role is high enough in hierarchy

## Bot Health Checks

### Quick Status Check:
```bash
# Check if bot is running
npm start

# Should show:
# ✅ Bot ready! Logged in as Madden Bot#XXXX
# 📊 Test Mode: DISABLED
# 💾 Storage initialized
```

### Environment Verification:
```bash
# Test configuration
node -e "const config = require('./config'); console.log('Test mode:', config.isTestMode());"
```

### Service Testing:
```bash
# Test core services
node -e "
try {
  const team = require('./services/teams');
  const wallet = require('./services/wallet'); 
  const shop = require('./data/devshop');
  console.log('✅ All services loaded successfully');
} catch(e) {
  console.log('❌ Service error:', e.message);
}
"
```

## Emergency Recovery Steps

If bot is completely non-functional:

1. **Full Restart**:
   ```bash
   # Stop bot (Ctrl+C)
   # Clear any locks
   rm -f data/*.lock
   # Restart
   npm start
   ```

2. **Re-deploy Commands**:
   ```bash
   node deploy-commands.js
   ```

3. **Check Logs**: Look for error patterns in console output

4. **Permission Reset**: 
   - Kick bot from server
   - Re-invite with Administrator permission temporarily
   - Test commands
   - Reduce permissions to minimum required

## Monitoring and Prevention

### Log Key Events:
- Command executions (already implemented)
- Button interactions (already implemented) 
- Error patterns (already implemented)

### Regular Maintenance:
- Monitor storage file sizes
- Clear old data periodically
- Update Discord.js library regularly
- Test commands after Discord API updates

## Getting Help

1. Check console logs for specific error messages
2. Test individual services using the verification commands above
3. Verify Discord server settings and bot permissions
4. Check Discord status page for API issues