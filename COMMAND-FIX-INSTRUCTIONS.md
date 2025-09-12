# Fix Discord Slash Commands

## The Problem
Discord caches slash commands, so even though we removed the command files, Discord still shows the old commands.

## The Solution

### Step 1: Reinvite the Bot with Proper Permissions
Your bot needs the `applications.commands` scope to manage slash commands.

1. Go to Discord Developer Portal: https://discord.com/developers/applications
2. Click on your bot application
3. Go to "OAuth2" → "URL Generator"
4. Select scopes:
   - ✅ `bot`
   - ✅ `applications.commands`
5. Select permissions:
   - ✅ `Administrator` (or the specific permissions your bot needs)
6. Copy the generated URL
7. Open the URL and reinvite the bot to your server
8. Make sure to **kick the old bot instance first** if needed

### Step 2: Clear Old Commands (Optional)
If you want to be extra sure, run this command:
```bash
node clear-commands.js
```

### Step 3: Deploy Clean Commands
```bash
node deploy-commands.js
```

## Current Clean Command List (10 commands):
✅ `/admin` - Admin dashboard, settings, shop management  
✅ `/bid` - Team challenges, bidding, history  
✅ `/game` - Game management  
✅ `/prizepool` - View prize pool  
✅ `/rules` - League rules  
✅ `/shop` - Purchase upgrades  
✅ `/strike` - Strike system  
✅ `/team` - Team claiming and management  
✅ `/trade` - Trade management  
✅ `/wallet` - View spending and contributions  

## Removed Commands (were causing confusion):
❌ `/bid-demo` - Test command  
❌ `/bid-test` - Test command  
❌ `/commissioner` - Replaced by `/admin dashboard`  
❌ `/embed` - Redundant  
❌ `/my-purchases` - Info available in `/wallet`  
❌ `/pending-upgrades` - Available in `/admin dashboard`  
❌ `/submit-payment` - Integrated into other workflows  

## After Fix
Your users will see a clean, organized list of 10 commands instead of 17+ confusing ones.