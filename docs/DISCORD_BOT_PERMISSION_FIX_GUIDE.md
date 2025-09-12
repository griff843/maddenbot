# Discord Bot Permission Fix Guide

## 🚨 CRITICAL: Command Deployment Issues

Your Discord bot is experiencing **Error 50001 "Missing Access"** when trying to deploy slash commands. This comprehensive guide will walk you through fixing these permission issues.

## 📋 Issues Identified

1. **Error 50001 "Missing Access"** - Bot lacks proper permissions to register slash commands
2. **Commands Not Appearing** - New commands (`bid-demo`, `bid-test`) exist in code but not in Discord
3. **Guild vs Global Commands** - Bot can deploy globally but not to specific guild
4. **OAuth2 Scope Issues** - Bot likely missing `applications.commands` scope

## 🔧 Immediate Solutions

### Option 1: Re-invite Bot with Correct Permissions (RECOMMENDED)

**Step 1: Generate New Invitation URL**
```
https://discord.com/api/oauth2/authorize?client_id=1412859176517894195&permissions=2048&scope=bot%20applications.commands
```

**Step 2: Remove and Re-add Bot**
1. Go to your Discord server
2. Server Settings → Members
3. Find "The Guys 26" bot → Right-click → Kick
4. Use the URL above to re-invite the bot
5. **IMPORTANT:** Make sure both scopes are checked:
   - ☑️ `bot`
   - ☑️ `applications.commands`

### Option 2: Manual Permission Grant

If you cannot re-invite:

1. **Server Settings** → **Roles**
2. Find the bot's role ("The Guys 26")
3. Edit role permissions
4. Under **General Permissions**, enable:
   - ☑️ Use Slash Commands
   - ☑️ Manage Messages (if needed)

### Option 3: Use Global Commands (Temporary)

Global commands were successfully deployed and will appear in **1 hour**. This is a temporary solution while you fix guild permissions.

## 🔍 Diagnostic Results

```
✅ Application ID: 1412859176517894195 (Correct)
✅ Guild ID: 1272981292222910494 (Correct)  
✅ Bot Token: Valid and working
❌ Guild Command Permissions: Missing Access
✅ Global Command Deployment: Successful (16 commands)
✅ Bot Running: Successfully connected to Discord
```

## 🛠️ Technical Analysis

### Current Bot Configuration
- **Discord.js Version:** 14.22.1 ✅
- **Commands Loaded:** 16/16 ✅
- **Test Mode:** Enabled ✅
- **Application ID Method:** API Retrieval ✅

### Permission Issues Detected
```
Error: DiscordAPIError[50001]: Missing Access
Route: PUT /applications/1412859176517894195/guilds/1272981292222910494/commands
Cause: Bot lacks applications.commands scope for guild-specific commands
```

### Commands Affected
All 16 commands are affected:
- `admin`, `bid-demo`, `bid-test`, `bid`, `commissioner`
- `embed`, `game`, `my-purchases`, `prizepool`, `rules`
- `shop`, `strike`, `submit-payment`, `team`, `trade`, `wallet`

## 📝 Step-by-Step Fix Instructions

### Method 1: Complete Bot Re-invitation (Most Reliable)

1. **Prepare the Invitation URL**
   ```
   https://discord.com/api/oauth2/authorize?client_id=1412859176517894195&permissions=2048&scope=bot%20applications.commands
   ```

2. **Remove Current Bot**
   - Discord Server → Server Settings → Members
   - Find "The Guys 26" → Right-click → Kick

3. **Re-invite with Proper Scopes**
   - Use the URL from step 1
   - Ensure both checkboxes are selected:
     - ☑️ `bot` (Bot permissions)
     - ☑️ `applications.commands` (Slash Commands)
   - Click "Authorize"

4. **Verify Permissions**
   - Bot should appear in member list
   - Run the deployment script again:
     ```bash
     node scripts/fix-deployment.js
     ```

5. **Test Commands**
   - Commands should appear immediately in Discord
   - Type `/` to see available commands

### Method 2: Manual Permission Assignment

If re-invitation isn't possible:

1. **Check Current Bot Role**
   - Server Settings → Roles
   - Find bot role (usually same name as bot)

2. **Verify Role Permissions**
   - Edit the bot's role
   - Ensure these permissions are enabled:
     - `Use Slash Commands`
     - `Send Messages`
     - `Read Message History`

3. **Check Role Hierarchy**
   - Bot role must not be below restrictive roles
   - Move bot role higher if needed

4. **Test Guild Command Deployment**
   ```bash
   node scripts/fix-deployment.js
   ```

### Method 3: Developer Portal Verification

1. **Go to Discord Developer Portal**
   - https://discord.com/developers/applications
   - Select your application (ID: 1412859176517894195)

2. **Verify OAuth2 Settings**
   - OAuth2 → General
   - Check that redirect URLs are properly set
   - Note the Client ID matches: `1412859176517894195`

3. **Check Bot Settings**
   - Bot → Token
   - Ensure token hasn't been regenerated recently
   - Verify bot has proper intents enabled

4. **Generate New Invite**
   - OAuth2 → URL Generator
   - Select scopes: `bot` + `applications.commands`
   - Select needed permissions
   - Use generated URL to re-invite

## ⚡ Quick Verification Commands

After fixing permissions, run these to verify:

```bash
# Test deployment
node scripts/fix-deployment.js

# Check if bot can access guild commands
node -e "
const { REST, Routes } = require('discord.js');
const rest = new REST({version: '10'}).setToken('${DISCORD_TOKEN}');
rest.get(Routes.applicationGuildCommands('1412859176517894195', '1272981292222910494'))
  .then(cmds => console.log('✅ Guild access works, found', cmds.length, 'commands'))
  .catch(err => console.error('❌ Still no guild access:', err.message));
"
```

## 🔄 Alternative Workarounds

### Temporary Global Commands
- ✅ Already deployed globally (will appear in 1 hour)
- All 16 commands will work server-wide
- Not ideal for development/testing

### Manual Command Registration
```bash
# Register individual commands if batch fails
node -e "
const deployer = require('./scripts/fix-deployment.js');
new deployer().tryIndividualDeployment('1412859176517894195');
"
```

## 📊 Success Indicators

You'll know it's fixed when:

1. **Deployment Script Shows:**
   ```
   ✅ Successfully accessed guild commands
   ✅ Successfully deployed X commands!
   ```

2. **Discord Shows:**
   - All commands appear when typing `/`
   - Commands execute without "Unknown interaction" errors
   - No more 50001 errors in logs

3. **Bot Logs Show:**
   ```
   ✅ Bot ready! Logged in as The Guys 26#8638
   📊 Command loading complete: 16 commands loaded
   (No deployment errors)
   ```

## 🚨 If Nothing Works

### Emergency Global Deployment
Global commands are already deployed and will appear in 1 hour. This ensures your bot remains functional while you fix guild permissions.

### Contact Discord Support
If the issue persists after trying all methods:
1. Document all error messages
2. Screenshot permission settings
3. Contact Discord Developer Support
4. Provide Application ID: `1412859176517894195`

## 📱 Testing Checklist

After applying fixes:

- [ ] Re-invite bot with correct scopes
- [ ] Run `node scripts/fix-deployment.js`
- [ ] Verify deployment shows "Successfully deployed"
- [ ] Check that commands appear in Discord (`/`)
- [ ] Test a simple command like `/rules`
- [ ] Verify new commands (`/bid-demo`, `/bid-test`) work
- [ ] Check bot logs for any remaining errors

## 🔗 Useful Resources

- **Bot Invitation URL:** https://discord.com/api/oauth2/authorize?client_id=1412859176517894195&permissions=2048&scope=bot%20applications.commands
- **Developer Portal:** https://discord.com/developers/applications/1412859176517894195
- **Discord.js Guide:** https://discordjs.guide/creating-your-bot/slash-commands.html
- **Permission Calculator:** https://discordapi.com/permissions.html

## 💡 Prevention Tips

1. **Always include `applications.commands` scope when inviting bots**
2. **Test deployment in development servers first**
3. **Keep APPLICATION_ID in environment variables**
4. **Regular permission audits for production bots**
5. **Monitor Discord API announcements for changes**

---

**Note:** The fixed deployment script (`scripts/fix-deployment.js`) includes comprehensive error handling and alternative deployment methods. Use it instead of the original `deploy-commands.js` for better reliability.