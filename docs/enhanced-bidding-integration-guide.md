# Enhanced Bidding Wars System - Integration Guide

## System Overview

The Enhanced Bidding Wars System provides a comprehensive solution for fair team bidding with:
- 24-hour challenge periods after team claims
- 4-hour structured bidding rounds with anti-sniping  
- Configurable quiet periods for fair timing
- Advanced participant notifications
- Admin controls for bid management

## Integration Checklist

### ✅ Core Components Created

1. **Enhanced Bidding Service** (`/services/enhanced-bidding.js`)
   - Challenge period management (24-hour windows)
   - Structured bidding rounds (4-hour cycles)
   - Anti-sniping mechanisms (15-minute extensions)
   - Bid war lifecycle management

2. **Bid Timer Manager** (`/services/bid-timer-manager.js`)
   - Fair timing mechanisms with recovery
   - Anti-sniping extension handling
   - Quiet period enforcement
   - Persistent timer recovery on restart

3. **Bid Notifications Service** (`/services/bid-notifications.js`)
   - Participant notifications (DM + thread)
   - Warning notifications (1h, 15min, 5min)
   - User preference management
   - Anti-spam and rate limiting

4. **Bid Command** (`/commands/bid.js`)
   - `/bid challenge` - Challenge owned teams
   - `/bid place` - Place bids in active wars  
   - `/bid status` - View team/bid status
   - `/bid history` - View bid history
   - `/bid active` - List active bid wars
   - `/bid settings` - Notification preferences
   - `/bid admin` - Admin management commands

### 📋 Integration Steps Required

#### Step 1: Update Existing Team Service Integration

```javascript
// In services/teams.js - Update claimTeam method
async claimTeam(userId, teamKey, guild) {
  // ... existing validation ...
  
  // After successful team claim, initialize challenge period
  const enhancedBidding = require('./enhanced-bidding');
  await enhancedBidding.initializeChallengeperiod(
    teamKey, 
    userId, 
    tierInfo.startPrice, 
    tier, 
    guild
  );
  
  // ... rest of existing logic ...
}
```

#### Step 2: Add Enhanced Bidding Initialization

```javascript
// In index.js - Add to bot startup
const enhancedBidding = require('./services/enhanced-bidding');
const bidTimerManager = require('./services/bid-timer-manager');

client.once(Events.ClientReady, async (readyClient) => {
  // ... existing startup code ...
  
  // Initialize enhanced bidding system
  console.log('🔥 Initializing Enhanced Bidding System...');
  
  // Recover any active timers
  await bidTimerManager.loadPersistedTimers();
  
  console.log('✅ Enhanced Bidding System ready');
});
```

#### Step 3: Add Button Handler Integration

```javascript
// In index.js - Update button interaction handler
else if (interaction.isButton()) {
  // ... existing button handlers ...
  
  // Add bid settings button handler
  else if (interaction.customId.startsWith('bid_settings_')) {
    const bidCommand = client.commands.get('bid');
    if (bidCommand && bidCommand.handleSettingsButton) {
      await bidCommand.handleSettingsButton(interaction);
    }
  }
}
```

#### Step 4: Add Required Dependencies

```bash
# Install required dependency
npm install uuid
```

#### Step 5: Configuration Setup

Add to your config file:
```javascript
// Enhanced Bidding Configuration
ENHANCED_BIDDING_ENABLED: true,
BID_WARS_CHANNEL_ID: 'your_bid_wars_channel_id',
TIER1_BIDDING_CHANNEL_ID: 'your_tier1_bidding_channel_id'
```

## Database Schema

### New Storage Files Required

1. **`storage/enhanced-bids.json`** - Active bid wars
2. **`storage/team-statuses.json`** - Enhanced team status tracking  
3. **`storage/bidding-config.json`** - System configuration
4. **`storage/notification-preferences.json`** - User notification preferences
5. **`storage/timer-recovery.json`** - Timer recovery data

### Data Migration

```javascript
// Migration script to convert existing team data
const migrateToEnhancedBidding = async () => {
  const existingTeams = loadData('teams');
  const newTeamStatuses = {};
  
  for (const [teamKey, teamData] of Object.entries(existingTeams)) {
    if (teamData.ownerId) {
      newTeamStatuses[teamKey] = {
        ownerId: teamData.ownerId,
        status: 'OWNED', // Existing teams skip challenge period
        claimedAt: teamData.claimedAt,
        price: teamData.price,
        tier: teamData.tier,
        challengeEligible: false, // Grandfathered teams
        lastStatusChange: Date.now()
      };
    }
  }
  
  saveData('team-statuses', newTeamStatuses);
};
```

## Configuration Options

### Default Configuration
```javascript
{
  challengePeriodHours: 24,        // 24-hour challenge window
  roundDurationHours: 4,           // 4-hour bidding rounds
  antiSnipeMinutes: 15,            // 15-minute anti-snipe extension
  maxExtensions: 3,                // Max 3 extensions per round
  maxTotalRounds: 6,               // Max 6 rounds before forced end
  minIncrement: 5,                 // $5 minimum bid increment
  
  quietPeriods: [{
    name: "Night Hours",
    start: "23:00",               // 11 PM EST
    end: "07:00",                 // 7 AM EST
    timezone: "America/New_York",
    enabled: true
  }],
  
  notificationSettings: {
    roundWarningMinutes: 60,      // 1-hour warning
    finalWarningMinutes: 15,      // 15-minute warning
    newBidImmediate: true         // Immediate new bid alerts
  }
}
```

## Testing Scenarios

### Phase 1: Challenge Period Testing
1. ✅ Claim team → Verify 24-hour challenge period starts
2. ✅ Challenge team during period → Verify bid war creation
3. ✅ No challenge received → Verify automatic transition to OWNED
4. ✅ Challenge period notifications work correctly

### Phase 2: Structured Rounds Testing  
1. ✅ 4-hour round duration enforcement
2. ✅ Anti-sniping extensions (15min, max 3)
3. ✅ Round progression and notifications
4. ✅ Maximum round limits (6 rounds max)

### Phase 3: Fair Timing Testing
1. ✅ Quiet period enforcement
2. ✅ Timezone handling
3. ✅ Timer recovery after bot restart
4. ✅ Anti-abuse measures

### Phase 4: Notification Testing
1. ✅ DM notifications to participants
2. ✅ Thread notifications  
3. ✅ Warning notifications (1h, 15min, 5min)
4. ✅ User preference management

## Admin Commands Reference

- `/bid admin force-end <team>` - Force end active bid war
- `/bid admin cancel <team>` - Cancel and restore previous owner  
- `/bid admin extend <team> <minutes>` - Manual round extension
- `/bid admin quiet-toggle` - Toggle quiet period enforcement
- `/bid admin stats` - View system statistics

## Monitoring & Maintenance

### Key Metrics to Monitor
- Active bid wars count
- Timer recovery success rate  
- Notification delivery rates
- Average bid war duration
- Anti-snipe extension frequency

### Log Messages to Watch
- `✅ Challenge period started for {team}`
- `🔥 Challenge started: {user} challenging {owner} for {team}`
- `⏰ Anti-snipe extension {X}/{maxExtensions} for {team}`
- `🏆 Bid war completed: {winner} wins {team} for ${amount}`
- `⚠️ Found {X} expired timers during recovery`

## Troubleshooting

### Common Issues

1. **Timers Not Recovering**
   - Check `storage/timer-recovery.json` exists
   - Verify bot has write permissions
   - Check for system clock changes

2. **Notifications Not Sending**
   - Verify user DM settings
   - Check Discord API rate limits
   - Validate channel permissions

3. **Challenge Period Not Starting** 
   - Verify `initializeChallengeperiod` is called after team claims
   - Check enhanced bidding service initialization
   - Validate configuration settings

4. **Anti-Sniping Not Working**
   - Check system time accuracy
   - Verify timer scheduling
   - Review extension counting logic

## Performance Considerations

### Optimization Tips
- Enable quiet periods during low-activity hours
- Configure reasonable notification limits
- Monitor timer count and clean up expired data
- Use efficient database queries for large datasets

### Scaling Recommendations
- Implement database indexing for team lookups
- Add caching for frequently accessed bid data
- Consider rate limiting for high-traffic scenarios
- Monitor memory usage with many concurrent bid wars

## Security & Anti-Abuse

### Built-in Protections
- Maximum 1 active challenge per user
- Minimum time between bids per user  
- Bid validation and increment enforcement
- Anti-spam notification controls
- Admin override capabilities

### Additional Recommendations
- Monitor for suspicious bidding patterns
- Implement user reputation systems
- Add funding validation before accepting bids
- Log all bid activities for auditing

## Support & Maintenance

### Regular Tasks
- Weekly: Review active bid wars and cleanup expired data
- Monthly: Analyze system performance and optimize settings
- Quarterly: Review user feedback and adjust features

### System Health Checks
- Monitor timer recovery on bot restarts
- Verify notification delivery rates
- Check database integrity and cleanup
- Review configuration for seasonal adjustments

---

## Quick Start Commands

After integration, test with these commands:

```bash
# Test basic functionality
/bid status Bears        # Check team status
/bid active             # List active bid wars
/bid settings           # Check notification preferences

# Test challenge (admin/testing)
/bid challenge Bears 50  # Challenge Bears for $50

# Admin testing
/bid admin stats         # View system statistics
```

The enhanced bidding wars system is now ready for deployment with comprehensive fair timing mechanisms that address all the original issues with the bidding system.