# Discord Bot Setup & Deployment Guide

This guide provides step-by-step instructions for setting up your Discord bot and resolving common deployment issues.

## 🚨 Current Status

**Token Status**: ❌ Invalid/Expired  
**Commands Status**: ❌ Not Deployed  
**Bot Status**: ❌ Cannot Connect  

## 🔧 Quick Fix Steps

### Step 1: Get a New Discord Token

1. Go to https://discord.com/developers/applications
2. Select your bot application (ID: `1412859176517894195`)
3. Navigate to the "Bot" section
4. Click "Reset Token" 
5. **IMPORTANT**: Copy the new token immediately - it will only be shown once!

### Step 2: Update Your Environment File

1. Open your `.env` file in the project root
2. Replace the current `DISCORD_TOKEN` value:

```bash
# OLD (expired):
DISCORD_TOKEN=YOUR_DISCORD_TOKEN_HERE

# NEW (replace with your actual token):
DISCORD_TOKEN=YOUR_DISCORD_TOKEN_HERE
```

### Step 3: Verify Your Configuration

Run our token validation utility:

```bash
npm run validate-token
```

This will check your token and show any configuration issues.

### Step 4: Deploy Commands

Once your token is valid, deploy your commands:

```bash
npm run deploy
```

### Step 5: Start Your Bot

```bash
npm start
```

## 📋 Required Environment Variables

Make sure these are all set in your `.env` file:

```bash
# Discord Configuration
DISCORD_TOKEN=YOUR_DISCORD_TOKEN_HERE
APPLICATION_ID=1412859176517894195
GUILD_ID=1272981292222910494
COMMISSIONER_ROLE_ID=1273035976041693257

# Other required variables...
```

## 🔍 Testing & Validation Commands

We've created several utilities to help you troubleshoot:

| Command | Purpose |
|---------|---------|
| `npm run validate-token` | Check if your Discord token is valid |
| `npm run deploy` | Deploy all commands using our robust system |
| `npm run deploy-legacy` | Fallback deployment with detailed troubleshooting |
| `npm start` | Start the bot with automatic command registration |

## 🛠️ Common Issues & Solutions

### Issue 1: "Invalid Token" Error

**Symptoms**: 401 Unauthorized, "TokenInvalid" errors

**Solution**: 
1. Get a new token from Discord Developer Portal
2. Update your `.env` file
3. Restart the bot

### Issue 2: Commands Not Appearing in Discord

**Symptoms**: Bot connects but slash commands don't show up

**Solutions**:
1. Check bot permissions in Discord server
2. Ensure bot was invited with `applications.commands` scope
3. Try manual deployment: `npm run deploy`
4. Re-invite bot with proper permissions

### Issue 3: "Missing Access" (Error 50001)

**Symptoms**: Commands fail to deploy with permission errors

**Solutions**:
1. Re-invite bot with this URL:
   ```
   https://discord.com/api/oauth2/authorize?client_id=1412859176517894195&permissions=2048&scope=bot%20applications.commands
   ```
2. Check bot role permissions in Discord server
3. Ensure bot role is above other restricted roles

### Issue 4: Bot Starts But Commands Don't Work

**Solutions**:
1. Check if commands are registered: Look in Discord server settings → Integrations
2. Verify bot has "Use Slash Commands" permission
3. Check console logs for specific error messages

## 🚀 New Features Implemented

### Automatic Command Registration
- Commands are now automatically registered when the bot starts
- No more manual deployment needed for routine updates
- Fallback to manual deployment if automatic fails

### Robust Deployment System
- Multiple deployment methods (guild, global, individual)
- Comprehensive error handling and troubleshooting
- Token validation and format checking
- Detailed logging and status reporting

### Enhanced Error Handling
- Clear error messages for common issues
- Automatic retry mechanisms
- Graceful degradation when services fail

## 📝 New Admin Commands Available

Once your bot is working, these new admin commands will be available:

- `/admin cancel-claim` - Cancel any user's pending team claim
- `/admin cleanup-orders` - Clean up duplicate orders and pending claims

## 🔄 Automatic Features

### On Bot Startup:
1. ✅ Load all commands from files
2. ✅ Validate configuration
3. ✅ Check if commands need updating
4. ✅ Automatically register commands if needed
5. ✅ Start all bot services

### Deployment Options:
1. **Automatic**: Commands register on bot startup
2. **Manual**: Use `npm run deploy` for immediate deployment
3. **Legacy**: Use `npm run deploy-legacy` for troubleshooting

## 💡 Pro Tips

1. **Always run `npm run validate-token` first** when having issues
2. **Keep your `.env` file secure** - never commit tokens to git
3. **Use `npm run deploy` after adding new commands**
4. **Check Discord server integrations** to see registered commands
5. **Monitor console logs** for detailed error information

## 🆘 Still Having Issues?

If you're still experiencing problems:

1. Run the diagnostic: `npm run validate-token`
2. Check the console output for specific errors
3. Verify all environment variables are set correctly
4. Ensure bot has proper permissions in Discord
5. Try re-inviting the bot with the provided URL

## 📱 Contact Information

For additional support, check:
- Console logs for detailed error messages
- Discord server settings → Integrations for command status
- Discord Developer Portal for bot configuration

---

**Remember**: The most common issue is an expired Discord token. Always start with `npm run validate-token` when troubleshooting!