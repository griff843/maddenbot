# 🚀 Enhanced Madden League Bot - Setup Guide

## ✅ **STEP 1: Deploy New Commands**

Register all the new slash commands with Discord:

```bash
node deploy-commands.js
```

This will register **all 30+ commands** including the new admin features.

---

## ✅ **STEP 2: Start the Enhanced Bot**

```bash
npm start
```

The bot will now initialize with:
- 📂 **Data persistence** (auto-saves every 5 minutes)
- 👑 **Role management** (tier-based role hierarchy)
- 📬 **Notification system** (DM alerts)
- 📅 **Season management**

---

## 🎯 **NEW FEATURES AVAILABLE:**

### **🔧 COMMISSIONER COMMANDS**
- `/transfer-team @from @to` - Transfer team between users
- `/remove-team @user` - Remove team (with optional refund)
- `/freeze-user @user true/false` - Freeze user transactions
- `/refund-upgrade @user playername` - Refund specific upgrade
- `/reset-season "Season Name"` - Archive & reset for new season
- `/set-week 5` - Update current week for trade deadlines
- `/force-save` - Manual backup
- `/league-stats` - View comprehensive statistics
- `/view-backups` - List available backups
- `/clean-data 90` - Remove old data (90+ days)

### **📊 ANALYTICS & AUDITING**
- `/analytics` - Dev shop analytics (Commissioner only)
- `/audit-upgrades @user` - Enhanced user audit with team tracking
- `/season-info` - View current season status

### **🎮 ENHANCED FEATURES**
- **Auto role assignment** with tier emojis (👑 Tier 1, ⭐ Tier 2, etc.)
- **Trade deadline enforcement** (auto-blocks trades after Week 10)
- **Duplicate upgrade prevention** (can't apply +1 Speed twice to same player)
- **Tier cap enforcement** with auto-commissioner alerts
- **Suspicious activity detection** (upgrades across multiple teams)
- **Enhanced receipts** with transaction IDs and formatting

---

## 📋 **ROLE HIERARCHY**

Teams now get beautiful tier-based roles:
- 👑 **Tier 1 Teams** (Red) - Chiefs, Bills, Eagles, etc.
- ⭐ **Tier 2 Teams** (Orange) - Jets, Jaguars, Chargers, etc.  
- 🔥 **Tier 3 Teams** (Yellow) - Steelers, Broncos, Rams, etc.
- 🎯 **Tier 4 Teams** (Green) - Titans, Colts, Texans, etc.

---

## 💾 **DATA PERSISTENCE**

Your bot now **automatically saves data** every 5 minutes to:
- `data/storage/botdata.json` - Main data file
- `data/storage/backups/` - Rotating backups (keeps 10)
- `data/storage/seasons/` - Season archives

**No more data loss on restarts!** 🎉

---

## 🚨 **AUTOMATED MODERATION**

The bot now automatically:
- ✅ **Prevents duplicate upgrades** on the same player
- ✅ **Enforces tier caps** with commissioner alerts  
- ✅ **Blocks trades after deadline**
- ✅ **Detects suspicious activity** (multiple team upgrades)
- ✅ **Verifies team roles** and auto-assigns if missing

---

## 📬 **NOTIFICATION SYSTEM**

Users get DM notifications for:
- 🔔 **Bid war updates** (outbid, won, lost)
- 🔔 **Trade approvals**
- 🔔 **Team transfers**
- 🔔 **Trade deadline warnings**
- 🔔 **Season resets**

---

## 🎮 **SEASON MANAGEMENT**

Track your league progression:
- **Current week** tracking
- **Trade deadline** enforcement (Week 10)
- **Season statistics** 
- **Championship records**
- **Full season archive** on reset

---

## ⚠️ **IMPORTANT NOTES**

1. **All existing commands still work** exactly as before
2. **Data automatically loads** from previous sessions
3. **Test mode still works** with `TEST_MODE=true`
4. **Role permissions** are automatically managed
5. **Commissioners get pinged** for violations

---

## 🐛 **TROUBLESHOOTING**

### Commands not appearing?
```bash
node deploy-commands.js
```

### Bot permissions needed:
- Send Messages
- Embed Links
- Manage Roles
- Manage Threads
- Read Message History
- Add Reactions
- Use Slash Commands
- Send Messages in DMs

### Data not saving?
Check that `data/storage/` directory exists and is writable.

---

## 🎉 **YOU'RE ALL SET!**

Your bot now has **enterprise-grade features**:
- ✅ Data persistence
- ✅ Advanced analytics  
- ✅ Automated moderation
- ✅ Season management
- ✅ Commissioner tools
- ✅ Beautiful role hierarchy
- ✅ Trade deadline enforcement

**Enjoy your enhanced Madden League experience!** 🏈