# Enhanced Bidding Wars System Architecture

## Overview

This document outlines the complete system architecture for the enhanced bidding wars system that addresses current limitations with fair timing mechanisms, challenge periods, and structured bidding rounds.

## Current Problems Addressed

1. **No bidding on owned teams** - New challenge system allows challenging current owners
2. **Missing 24-hour challenge period** - Implemented as "CHALLENGE_PERIOD" status
3. **No counter-bid mechanism** - Full bid war system with structured rounds
4. **Unfair 1-hour random timing** - Replaced with 4-hour structured rounds + anti-sniping

## System Architecture

### Core Components

#### 1. Enhanced Bidding Service (`services/enhanced-bidding.js`)
- Manages all bidding operations
- Handles challenge periods, active bids, and fair timing
- Implements anti-sniping and structured rounds

#### 2. Bid Timer Manager (`services/bid-timer-manager.js`)
- Manages timing for all bid phases
- Handles quiet periods and timezone considerations
- Implements anti-sniping extensions

#### 3. Bid Notification Service (`services/bid-notifications.js`)  
- Notifies all participants of bid activity
- Sends warnings before round endings
- Manages notification preferences

#### 4. Team Status Service (`services/team-status.js`)
- Enhanced team status tracking
- Manages challenge periods and bid transitions
- Handles status displays

## Database Schema

### Enhanced Team Data Structure
```javascript
{
  "teamName": {
    "ownerId": "user123",
    "status": "OWNED|CHALLENGE_PERIOD|ACTIVE_BID|AVAILABLE",
    "claimedAt": 1757332666918,
    "price": 40,
    "tier": "T2",
    "challengePeriodEnds": 1757419066918, // 24hrs after claim
    "challengeEligible": true,
    "bidWarId": "bidwar_bears_123", // if in active bid
    "lastStatusChange": 1757332666918
  }
}
```

### Enhanced Bid Wars Data Structure
```javascript
{
  "bidwar_bears_123": {
    "id": "bidwar_bears_123",
    "teamKey": "Bears",
    "status": "CHALLENGE_PERIOD|ACTIVE|FINAL_ROUND|COMPLETED|CANCELLED",
    "type": "CHALLENGE|TIER1_BIDDING|COUNTER_BID",
    
    // Timing Configuration
    "startedAt": 1757332666918,
    "currentRoundEnds": 1757347066918, // 4 hour rounds
    "finalWarningAt": 1757346166918,   // 15 min warning
    "antiSnipeExtensions": 2,          // Track extensions
    "maxExtensions": 3,                // Prevent infinite extensions
    
    // Bid Information
    "startPrice": 40,
    "currentBid": 55,
    "currentBidder": "user456",
    "minIncrement": 5,
    "previousOwner": "user123",        // For challenge bids
    
    // Round Management
    "roundNumber": 2,
    "totalRounds": 6,                  // Max rounds before forced end
    "isQuietPeriod": false,            // During configured quiet hours
    
    // Participants & History
    "participants": ["user123", "user456", "user789"],
    "bidHistory": [
      {
        "userId": "user123",
        "amount": 40,
        "timestamp": 1757332666918,
        "type": "OPENING_BID|COUNTER_BID|FINAL_BID",
        "roundNumber": 1
      }
    ],
    
    // Notifications
    "notificationsSent": {
      "roundWarning": ["user123", "user456"],
      "finalWarning": [],
      "newBid": ["user123", "user456", "user789"]
    },
    
    // Threading
    "threadId": "1234567890",
    "channelId": "9876543210",
    "messageIds": {
      "status": "msg123",
      "leaderboard": "msg456"
    }
  }
}
```

### Configuration Schema
```javascript
{
  "biddingConfig": {
    "challengePeriodHours": 24,
    "roundDurationHours": 4,
    "antiSnipeMinutes": 15,
    "maxExtensions": 3,
    "maxTotalRounds": 6,
    "minIncrement": 5,
    
    "quietPeriods": [
      {
        "name": "Night Hours",
        "start": "23:00",
        "end": "07:00", 
        "timezone": "America/New_York",
        "enabled": true
      }
    ],
    
    "notificationSettings": {
      "roundWarningMinutes": 60,
      "finalWarningMinutes": 15,
      "newBidImmediate": true
    }
  }
}
```

## System Flow

### Phase 1: Challenge Period (24 Hours)

```
Team Claimed → CHALLENGE_PERIOD (24h) → OWNED (if no challenges)
     ↓
  Challenge → ACTIVE_BID → Structured Rounds → Winner
```

1. **Team Claim**: Team enters 24-hour CHALLENGE_PERIOD
2. **Challenge Window**: Anyone can challenge with higher bid
3. **Transition**: If challenged → ACTIVE_BID, else → OWNED

### Phase 2: Structured Bidding Rounds

```
ACTIVE_BID → Round 1 (4h) → Round 2 (4h) → ... → Final Round → Winner
     ↓           ↓              ↓                    ↓
Anti-Snipe → Extension → Anti-Snipe → Extension → Force End
```

1. **4-Hour Rounds**: Each round lasts 4 hours
2. **Anti-Sniping**: Bid in last 15 min extends by 15 min (max 3 extensions)
3. **Max Rounds**: Maximum 6 rounds before forced conclusion
4. **Quiet Periods**: No new bids during configured quiet hours

### Phase 3: Advanced Mechanics

- **Minimum Increments**: $5 minimum increase required
- **Participant Tracking**: All bidders tracked and notified
- **Status Updates**: Real-time status in dedicated threads
- **Notifications**: Round warnings, final warnings, new bid alerts

## Implementation Plan

### 1. Core Services
- Enhanced Bidding Service (main logic)
- Bid Timer Manager (timing & scheduling) 
- Notification Service (participant alerts)
- Team Status Service (status management)

### 2. Commands
- `/bid challenge <team> <amount>` - Challenge current owner
- `/bid status <team>` - View current bid status
- `/bid history <team>` - View bid history
- `/bid settings` - User notification preferences

### 3. Admin Commands  
- `/admin bid force-end <team>` - Force end bid war
- `/admin bid extend <team>` - Manual extension
- `/admin quiet-period toggle` - Enable/disable quiet periods

### 4. UI Components
- Enhanced status embeds with round information
- Bid leaderboards with participant rankings
- Countdown timers with anti-snipe indicators
- Notification preference panels

## Anti-Abuse Measures

### Bid Limits
- Maximum 1 active challenge per user
- Cooldown periods between challenges
- Validation of bid amounts and user funds

### Timing Protection
- Quiet period enforcement
- Anti-snipe extension limits
- Maximum total round limits

### Spam Prevention  
- Rate limiting on bid commands
- Minimum time between bids per user
- Auto-moderation of excessive notifications

## Configuration Options

### Server Settings
- Challenge period duration (12-48 hours)
- Round duration (2-8 hours)  
- Anti-snipe timing (10-30 minutes)
- Quiet periods (customizable by timezone)

### User Preferences
- Notification frequency
- Preferred notification methods
- Opt-out options

## Backwards Compatibility

The new system maintains compatibility with existing:
- Team ownership data
- Current bid wars (migrated to new format)
- Tier configuration
- User data and roles

## Performance Considerations

### Optimization
- Efficient timer management with single scheduler
- Batched notifications to reduce API calls
- Cached status updates for frequently accessed data
- Background cleanup of expired bid data

### Scalability
- Support for multiple concurrent bid wars
- Efficient database queries with indexing
- Memory-efficient timer storage
- Asynchronous processing for heavy operations