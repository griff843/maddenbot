# Madden Franchise Discord Bot

A comprehensive Discord bot for managing Madden Franchise leagues with team claiming, bidding systems, dev shop, and league management features.

## 🚀 Features

### Team Management
- **Tier-based team system** (T1-T4) with different pricing structures
- **Automatic role assignment** with custom team roles
- **Bidding system** with auto-extending timers for contested teams
- **Tier 1 exclusive bidding** with dedicated channels

### Dev Shop System
- **Tier-aware catalog** with purchase limits based on team tier
- **Advanced validation** for upgrade rules (QB packages, speed boosts, etc.)
- **25% discount "Buy All" packages** for bulk purchases
- **Comprehensive audit system** with violation detection

### Financial Tracking
- **Prize pool management** with automatic contributions
- **Receipt system** with commissioner notifications
- **Spending tracking** per user with detailed breakdowns
- **Real-time prize pool displays**

### League Management
- **Strike system** with automated warnings
- **Trade submission and approval** workflow
- **Comprehensive rule system** with multiple sections
- **Commissioner-only admin tools**

### Quality of Life
- **Test mode** for development and testing
- **Rich embeds** with interactive buttons
- **Autocomplete** for team and item selection
- **Persistent JSON storage** with atomic writes

## 📋 Requirements

- Node.js 18.0.0 or higher
- Discord.js v14
- A Discord bot token and application
- A Discord server with appropriate permissions

## ⚙️ Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd madden-bot
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` with your configuration:
   ```env
   # Required
   DISCORD_TOKEN=your_discord_token_here
   GUILD_ID=your_guild_id_here
   COMMISSIONER_ROLE_ID=1273035976041693257

   # Fixed Channels (provided)
   LG_RULES_CHANNEL_ID=1272989637245276181
   LG_CHAT_CHANNEL_ID=1272981316979265539
   DEV_SHOP_CHANNEL_ID=1272989562674614304
   RECEIPTS_CHANNEL_ID=1272989807294943242
   POT_TOTALS_CHANNEL_ID=1272989934822625361
   TEAM_TIER_CHANNEL_ID=1272989533994221650
   TEAM_LIST_CHANNEL_ID=1272989494261452903

   # Configurable via /admin set-channels
   TIER1_BIDDING_CHANNEL_ID=
   BID_WARS_CHANNEL_ID=

   # Bot Configuration
   TEST_MODE=true
   ```

4. **Deploy slash commands**
   ```bash
   npm run deploy
   ```

5. **Start the bot**
   ```bash
   npm start          # Production mode
   npm run dev        # Development mode (auto-restart)
   ```

## 🎮 Commands

### Team Commands
- `/team store` - View all teams by tier with availability
- `/team claim <team>` - Claim a team or start bid war

### Bidding Commands
- `/bid start <team>` - Start a bid war (Tier 1 only)
- `/bid place <team> <amount>` - Place a bid
- `/bid status [team]` - Check bid status
- `/bid close <team>` - Close bid war (Commissioner only)

### Dev Shop Commands
- `/shop view` - View tier-aware catalog
- `/shop buy <item> [player] [quantity]` - Purchase an item
- `/shop buy-all` - Purchase all available items (25% off)
- `/shop limits` - View remaining purchase limits

### Financial Commands
- `/wallet me` - View personal spending and purchases
- `/wallet user <user>` - View another user's wallet (Commissioner)
- `/prizepool view` - View prize pool total and contributors

### League Management
- `/strike add <user> <reason>` - Add strike (Commissioner)
- `/strike list [user]` - List strikes for user
- `/strike remove <user> <strike_id>` - Remove strike (Commissioner)
- `/trade submit <details>` - Submit trade for approval
- `/trade list` - List pending trades (Commissioner)
- `/trade approve <id>` - Approve trade (Commissioner)
- `/trade reject <id> [reason]` - Reject trade (Commissioner)

### Rules & Documentation
- `/rules post` - Post complete rulebook (Commissioner)
- `/rules view <section>` - View specific rule section

### Admin Commands
- `/admin set-channels` - Configure bidding channels
- `/admin post-shop` - Post/refresh dev shop overview
- `/admin config` - View bot configuration

## 🏗️ Architecture

### Core Structure
```
├── index.js              # Main bot entry point
├── deploy-commands.js    # Slash command registration
├── config.js            # Configuration management
├── package.json         # Dependencies and scripts
├── .env.example         # Environment template
├── commands/            # Slash command handlers
├── services/            # Business logic services
├── data/               # Data models and configuration
└── storage/            # JSON persistence files
```

### Key Services
- **TeamService** - Team claiming, role management
- **BiddingService** - Bid war management with timers
- **DevShopService** - Purchase validation and limits
- **WalletService** - Financial tracking and prize pool
- **Storage** - JSON persistence with atomic writes

## 📊 Data Models

### Team Tiers & Pricing
- **T1 (Elite)**: Bid-only, start $50, 2-hour timeout - Eagles, Ravens, Chiefs, Lions, Bills, 49ers, Dolphins, Cowboys
- **T2 (Competitive)**: $40, 1-hour timeout if contested - Bengals, Texans, Packers, Jaguars, Chargers, Steelers, Browns, Falcons  
- **T3 (Wild Card)**: $30, 1-hour timeout if contested - Buccaneers, Rams, Colts, Seahawks, Raiders, Saints, Vikings, Titans
- **T4 (Rebuilding)**: $15, 1-hour timeout if contested - Jets, Broncos, Commanders, Bears, Giants, Panthers, Cardinals, Patriots

### Dev Shop Items
The bot includes all specified items with exact pricing and tier limits:
- **QB Package (90 OVR + X-Factor)** - $25 (once per team per season)
- **95 X-Factor** - $25 (T2: 1, T3: 1, T4: 2)
- **85 Superstar** - $15 (T1: 1, T2: 1, T3: 2, T4: 2)
- **Route Tech or One Step** - $20 (all tiers: 1)
- **X-Factor** - $10 (T1: 1, T2: 1, T3: 2, T4: 2)
- **2 Superstar Abilities** - $5 (all tiers: 1)
- **Rookie Superstar** - $10 (all tiers: 1)
- **+3 Speed** - $10 (max 2 players per team)
- **Normal Progression Points** - $1 each (T1: 10, T2: 15, T3: 20, T4: 25)
- **Kicker 85 Superstar** - $5 (all tiers: 1)
- **Age Reduction** - $1 per year (20 year bank per team)

### Bidding System
- **Auto-extending timers** - New bids extend the deadline
- **Thread-based wars** - Each bid war gets its own thread
- **Automatic role transfer** - Winner gets team role automatically
- **Commissioner controls** - Manual override capabilities

## 🧪 Testing

### Test Mode Features
When `TEST_MODE=true`:
- No Discord roles created/assigned
- "(TEST)" labels added to embeds
- Console logging instead of some Discord actions
- All data still persists to storage

### Validation Checklist
1. ✅ Claim T2 team → role assigned, team-list updated, pot updated
2. ✅ Contested claim → auto bid war in correct channel
3. ✅ T4 user speed boost limits → 2 max enforced
4. ✅ QB 90 XF package → once per season, target QB validation
5. ✅ Buy-All 25% discount → correct calculation
6. ✅ Shop limits → accurate remaining counts
7. ✅ Audit system → purchase tracking with flags
8. ✅ Rules posting → formatted embeds in correct channel
9. ✅ Strike system → tracking with thresholds
10. ✅ Trade workflow → submission → commissioner review → approval

## 🔧 Configuration

### Required Permissions
The bot needs these Discord permissions:
- Send Messages
- Embed Links  
- Manage Roles
- Manage Threads
- Read Message History
- Add Reactions
- Use Slash Commands
- View Channels

### Channel Configuration
Fixed channels are set via environment variables. Bidding channels can be configured at runtime:
```bash
/admin set-channels tier1-bidding:#channel bid-wars:#channel
```

### Role Setup
The bot requires a Commissioner role with the ID specified in `COMMISSIONER_ROLE_ID`. Team roles are created automatically as `🏈 {TEAM} GM`.

## 📈 Monitoring & Maintenance

### Data Persistence
- All data stored in `storage/` directory as JSON files
- Atomic writes prevent data corruption
- Automatic initialization of required data structures

### Logging
- Console logs in test mode
- Error handling with graceful degradation
- Command execution tracking

### Backup Recommendations
- Regular backups of `storage/` directory
- Monitor log files for errors
- Test restore procedures

## 🤝 Support

### Common Issues

**Commands not showing up:**
- Run `npm run deploy` to register commands
- Check bot permissions in server
- Verify `GUILD_ID` is correct

**Roles not being assigned:**
- Check "Manage Roles" permission
- Ensure bot role is above team roles
- Verify not in `TEST_MODE`

**Channels not working:**
- Verify channel IDs in `.env`
- Use `/admin config` to check configuration
- Set bidding channels with `/admin set-channels`

### Development

**Adding new commands:**
1. Create file in `commands/` directory
2. Follow existing command structure
3. Run `npm run deploy` to register
4. Test in development server

**Modifying data structures:**
1. Update relevant service files
2. Consider migration for existing data
3. Test thoroughly before production

## 📄 License

MIT License - see LICENSE file for details

---

🏈 Built for competitive Madden Franchise leagues with comprehensive team, financial, and league management features.