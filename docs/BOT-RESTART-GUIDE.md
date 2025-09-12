# Bot Restart Guide & Verification

## 🔄 Why Restart is Needed

**Issues Fixed That Require Restart:**
1. **Payment System Integration** - PayPal service improvements need to load
2. **Team Ownership Validation** - New validation logic needs to be active
3. **Memory Caching** - Fresh data loading from storage files
4. **Command Registration** - Updated command handlers need to reload

---

## 🚀 Restart Steps

### **1. Stop the Bot**
```bash
# If running via PM2
pm2 stop madden-bot

# If running directly
Ctrl + C (in terminal)

# If running as service
sudo systemctl stop madden-bot
```

### **2. Verify Changes Applied**
```bash
cd C:\Users\griff\OneDrive\Desktop\madden-bot
node scripts/verify-bot-restart.js
```

### **3. Start the Bot**
```bash
# If using PM2
pm2 start madden-bot
pm2 logs madden-bot

# If running directly  
npm start

# If using service
sudo systemctl start madden-bot
```

---

## ✅ Post-Restart Verification Tests

### **Test 1: Team Ownership Restrictions**
```
1. User with no team: /team claim Cowboys
   Expected: ✅ Shows payment selection

2. User with Cowboys: /team claim Patriots  
   Expected: ❌ "You already own Cowboys. You can only own one team at a time."

3. User with Cowboys: /bid challenge Cowboys 60
   Expected: ❌ "You cannot challenge your own team (Cowboys). You already own it!"
```

### **Test 2: Team Release System**
```
1. User with team: /team release
   Expected: ✅ "You have successfully released [TeamName]"
   
2. Verify team shows as available in /team store
   Expected: ✅ Team listed as unowned
```

### **Test 3: Payment System**
```
1. User: /team claim Patriots
   Expected: ✅ Payment method selection with Patriots logo

2. Click "PayPal"
   Expected: ✅ PayPal button appears OR error message if PayPal unavailable

3. Click "Zelle" 
   Expected: ✅ Clear instructions with payment details and upload button
```

### **Test 4: Challenge System**
```
1. User: /bid challenge [unowned_team] 50
   Expected: ❌ "Team is not owned by anyone. Use /team claim instead."

2. User: /bid challenge [owned_team] 50  
   Expected: ✅ Bid war created OR window closed message
```

---

## 🔍 Verification Script Output

**Expected Output:**
```
🔄 Bot Restart Verification Starting...

1️⃣ Testing Team System...
   ✅ Team service loaded successfully
   📊 Currently owned teams: [number]
   ✅ Team utilities working (logos, colors)
   ✅ teams.json exists
   ✅ users.json exists

2️⃣ Testing Payment System...
   ✅ Unified Payment Service loaded
   ✅ PayPal Service loaded
   🔧 PayPal Environment: sandbox
   🔑 PayPal configured: true/false
   ✅ Manual Payment Service loaded
   ✅ Shop Embeds utility loaded

3️⃣ Testing Command Loading...
   ✅ Team command loaded
   ✅ Bid command loaded
   ✅ Shop command loaded
   ✅ Admin command loaded

4️⃣ Testing Discord Integration...
   ✅ Discord.js library loaded
   ✅ All required environment variables present

5️⃣ Testing Payment Flow (Simulation)...
   ✅ Order creation successful
   ✅ Order embed creation successful
   🧹 Test order cleaned up

✅ Bot Restart Verification Complete!
```

---

## 🚨 Troubleshooting

### **If Payment System Still Not Working:**
1. Check PayPal credentials in `.env`
2. Verify webhook URLs are accessible
3. Check console logs for specific errors
4. Test with manual payments first

### **If Team Data Not Saving:**
1. Check file permissions on `storage/` folder
2. Verify `teams.json` and `users.json` exist
3. Check console for save errors
4. Restart bot completely (not just reload)

### **If Commands Not Working:**
1. Run `npm run deploy` to register slash commands
2. Check bot permissions in Discord server
3. Verify guild ID in `.env` matches your server
4. Check bot has necessary roles

---

## 📋 Critical Files Changed

**Modified Files:**
- `commands/team.js` - Team ownership validation, release command
- `commands/bid.js` - Self-challenge prevention
- `services/teams.js` - Enhanced data persistence, logging
- `services/payments/unified-payment-service.js` - Error handling

**New Files:**
- `scripts/verify-bot-restart.js` - Verification script
- `docs/TEAM-OWNERSHIP-FIXES.md` - Fix documentation
- `docs/PAYMENT-SYSTEM-OUTCOMES.md` - Payment flow guide

---

## 🎯 Success Indicators

**✅ Everything Working When:**
- Team ownership limited to 1 per user
- Self-challenge prevention active  
- Team release command functional
- PayPal payments work OR show proper error
- Manual payments show clear instructions
- Data persists after bot restart
- Team logos display in payment flows