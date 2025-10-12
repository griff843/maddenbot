# Game of the Week (GOTW) Setup - Complete! 🏈

## ✅ What's Been Done

## 🆕 2‑Click GOTW Creation (Slash Command)
- Run `/gotw list-week week:N`
- Select the desired matchup from the dropdown (Away @ Home)
- The bot posts the standardized GOTW poll in your configured channel and replaces the ephemeral message with a success embed

Requirements:
- GOTW_ENABLED=true and GOTW_CHANNEL_ID set in .env
- Schedule seeded on this bot (`/season create` + `/schedule seed`)
- No Neon API is required




## 🔄 Recent Enhancements (2025-10)

### Updated `/gotw edit-kickoff`
- Parameter changed from `gotw-id:<number>` to `week:<number>`
- Added optional `lock:<boolean>` parameter to lock the poll immediately after updating kickoff
- New usage:
  - `/gotw edit-kickoff week:<number> kickoff:<ISO_timestamp> lock:<true|false>`
- Example:
  - `/gotw edit-kickoff week:6 kickoff:2025-10-12T02:00:00.000Z lock:true`

### Automatic league-wide announcement on poll creation
- When a GOTW poll is created (via `/gotw create-quick` or `/gotw create-from-schedule`), the bot posts an announcement to your league general chat
- Requires `LEAGUE_GENERAL_CHANNEL_ID` in `.env`
- Announcement includes:
  - Matchup (Away @ Home) and Week number
  - Kickoff time using Discord dynamic timestamp `<t:unix:F>`
  - NP reminder: “Vote now to earn +1 NP if you pick correctly! Only votes BEFORE kickoff count.”
  - A "Jump to Poll →" button that links to the poll message in the GOTW channel
- Uses `@everyone` ping in the announcement content
- The poll itself still lives in the GOTW channel

### Kickoff timestamp display enhancements
- `/gotw list-week` shows kickoff timestamps in BOTH:
  - The embed body lines: `• Away @ Home — <t:unix:F>`
  - The select menu option descriptions: `Week N • <t:unix:F>`
- `/gotw create-quick` uses the same timestamp format for complete parity
- Discord dynamic timestamps auto-convert to the viewer’s local timezone

### 1. Updated GOTW Embeds (NFL-Style Graphics)
- **Team logos display side-by-side** (thumbnail = away team, image = home team)
- **Team colors** used for embed color scheme
- **Clean vs layout** with team names and matchup info
- **NP rewards displayed** in description
- **Stream requirement reminder** in footer

**Visual Layout:**
```
🏈 GAME OF THE WEEK — Week 5

[Away Team Logo]                    [Home Team Logo]

✈️ AWAY          🆚          🏠 HOME
Jaguars                      Chiefs

🕐 Kickoff Time
[Discord Timestamp]

🗳️ Vote for the winner! Voting locks at kickoff.
✨ NP Rewards: Winner's owner gets +2 NP, all voters get +1 NP
📺 Stream Required: Away team must stream
```

### 2. Added GOTW Rules to Rules System
New section added to `storage/rules.json`:
- **GOTW Selection**: Set by staff in Neon app
- **Voting System**: Poll with buttons, locks when streamer goes live
- **Streaming Requirements**: Away team MUST stream or FW
- **NP Rewards**: +2 for winner's owner, +1 for voters
- **Auto-Lock**: Poll locks when GOTW streamer goes live
- **Multiple GOTWs**: Support for 2+ games per week

Access with `/rules` command - GOTW section will appear

### 3. Disabled Auto-Pick (Neon-Only Mode)
- Schedule publish NO LONGER auto-creates GOTWs
- GOTWs are set manually in Neon app by staff
- Use manual creation script when ready to post polls

### 4. Database Migration Applied
Created and ran GOTW tables:
- ✅ `gotw_games` - GOTW matchups and metadata
- ✅ `gotw_votes` - User voting records
- ✅ `np_wallet` - NP points for rewards

### 5. Created Manual GOTW Script
**File**: `scripts/create-week5-gotw.js`

This script creates both Week 5 GOTWs:
1. Jaguars @ Chiefs
2. Bengals @ Lions

---

## 🚀 How to Use

### Step 1: Configure Your .env
Add this to your `.env` file:

```env
# Game of the Week Configuration
GOTW_ENABLED=true
GOTW_CHANNEL_ID=YOUR_GOTW_CHANNEL_ID_HERE
LEAGUE_GENERAL_CHANNEL_ID=YOUR_GENERAL_CHANNEL_ID_HERE
GOTW_SOURCE=hybrid
GOTW_NEON_OVERRIDE_ENABLED=false
GOTW_AUTOPICK_ENABLED=false
GOTW_LOCK_EARLY_MIN=0
GOTW_FANOUT_TO_LG_CHAT=true
```

**Find your GOTW channel ID:**
1. Go to your Discord server
2. Right-click your #game-of-the-week channel
3. Click "Copy Channel ID"
4. Paste it in your .env

### Step 2: Restart Your Bot
```bash
npm restart
# or
pm2 restart madden-bot
```

### Step 3: Create Week 5 GOTWs
```bash
node scripts/create-week5-gotw.js
```

This will:
- ✅ Create both GOTW records in database
- ✅ Post polls with vote buttons in #gotw
- ✅ Post announcements in #lg-chat
- ✅ Schedule auto-lock when streamer goes live

---

## 📊 What Each GOTW Poll Looks Like

### Chiefs vs Jaguars Poll
- **Title**: 🏈 GAME OF THE WEEK — Week 5
- **Matchup**: Jaguars @ Chiefs (with logos)
- **Buttons**:
  - 🏠 Chiefs (blue button)
  - ✈️ Jaguars (gray button)
- **Color**: Jaguars orange (away team color)
- **Footer**: "Season 2025 • Week 5 • Must be streamed to count"

### Lions vs Bengals Poll
- **Title**: 🏈 GAME OF THE WEEK — Week 5
- **Matchup**: Bengals @ Lions (with logos)
- **Buttons**:
  - 🏠 Lions (blue button)
  - ✈️ Bengals (gray button)
- **Color**: Bengals orange (away team color)
- **Footer**: "Season 2025 • Week 5 • Must be streamed to count"

---

## 📋 Workflow for Future Weeks

### When Publishing Weekly Schedule:

1. **Set GOTWs in Neon App** (you already do this)
2. **Publish schedule** via `/schedule publish week:X`
3. **Create GOTW polls manually**:
   - Update the script with new week/teams OR
   - Use `/gotw` commands (if implemented)

### Manual Creation Template:
```javascript
// Update scripts/create-weekX-gotw.js
const season = 2025;
const week = X;

// GOTW 1
db.db.prepare(`INSERT INTO gotw_games ...`)
  .run(season, week, 'HomeTeam', 'AwayTeam', kickoffISO, 'neon', 0);

// GOTW 2
db.db.prepare(`INSERT INTO gotw_games ...`)
  .run(season, week, 'HomeTeam', 'AwayTeam', kickoffISO, 'neon', 0);
```

---

## 🎮 Auto-Lock Behavior

### When Streamer Goes Live:
1. **Twitch webhook** fires when GOTW player starts stream
2. **Bot detects** it's a GOTW participant
3. **Poll locks immediately**:
   - Vote buttons disabled
   - Embed updated: "🔒 Voting locked"
   - Footer: "🔒 Voting locked • Season X • Week Y • Must be streamed to count"
4. **#lg-chat updated**: "🔒 GOTW Poll Locked: Team @ Team. Results coming soon!"

### Manual Lock (if needed):
```javascript
// If auto-lock fails or you need to force-lock
const { lockPoll } = require('./features/gotw/gotwScheduler');
await lockPoll(gotwId, client);
```

---

## 🗳️ Voting & NP Rewards

### How Users Vote:
1. See poll in #gotw
2. Click 🏠 Home or ✈️ Away button
3. Get confirmation: "✅ Vote recorded: Team Name"
4. Can change vote until poll locks

### NP Distribution (After Game):
Staff finalizes result via `/gotw result` command (or button):
- **Winner's owner**: +2 NP
- **All voters**: +1 NP (regardless of pick)
- NP stored in `np_wallet` table
- Users can spend NP in Dev Shop

---

## 📁 Files Modified

### Core Features:
- ✅ `features/gotw/gotwAutoPost.js` - **NFL-style embeds with logos**
- ✅ `features/gotw/gotwScheduler.js` - Auto-lock at stream start
- ✅ `features/gotw/gotwVoteButtons.js` - Vote handling (already existed)

### Configuration:
- ✅ `config/gotw.js` - GOTW settings
- ✅ `.env.example` - Added GOTW variables

### Rules:
- ✅ `storage/rules.json` - Added GOTW rules section

### Schedule Integration:
- ✅ `commands/schedule.js` - **Disabled auto-pick** (Neon-only mode)

### Scripts:
- ✅ `scripts/create-week5-gotw.js` - Manual GOTW creation
- ✅ `scripts/apply-gotw-migration.js` - Database setup

### Database:
- ✅ `storage/madden-bot.db` - Tables created and ready

---

## 🐛 Troubleshooting

### Polls Not Appearing?
**Check:**
```bash
# 1. Verify GOTW_CHANNEL_ID is set
grep GOTW_CHANNEL_ID .env

# 2. Check logs
tail -f logs/bot.log | grep GOTW

# 3. Verify bot permissions in #gotw
# Bot needs: Send Messages, Embed Links, Add Reactions
```

### Poll Not Locking When Streamer Goes Live?
**Check:**
- Twitch integration is enabled (`TWITCH_ENABLED=true`)
- Webhook is configured and receiving events
- Team ownership data is correct (bot knows who owns each team)

### Logos Not Showing?
**Check:**
- Team names match exactly (case-sensitive): "Chiefs" not "chiefs"
- ESPN CDN is accessible (logos pull from espncdn.com)
- Discord can display the image URLs

---

## 🎯 Next Steps

1. **Add GOTW_CHANNEL_ID to .env** (get channel ID from Discord)
2. **Restart bot**: `npm restart`
3. **Run creation script**: `node scripts/create-week5-gotw.js`
4. **Check #gotw channel** for both polls
5. **Check #lg-chat** for announcement mirrors
6. **Test voting** by clicking buttons

---

## 📞 Support

**If polls don't appear:**
- Check bot console for errors
- Verify GOTW_CHANNEL_ID is correct
- Check bot permissions in target channel

**If auto-lock doesn't work:**
- Verify Twitch integration is running
- Check stream-alerts.js logs
- Ensure team ownership data is populated

**If logos don't display:**
- Team names must match data/teams.js exactly
- Try manual URL test: open logo URL in browser

---

## 🎉 Summary

You now have:
- ✅ **NFL-style GOTW embeds** with team logos and clean layout
- ✅ **GOTW rules** integrated into `/rules` command
- ✅ **Neon-only mode** (no auto-pick, manual creation)
- ✅ **Database ready** with all GOTW tables
- ✅ **Script to create Week 5 GOTWs** (Chiefs/Jags, Lions/Bengals)
- ✅ **Auto-lock on stream start** via Twitch integration
- ✅ **#lg-chat announcements** for engagement

Just add `GOTW_CHANNEL_ID` to your `.env` and run the script! 🚀
