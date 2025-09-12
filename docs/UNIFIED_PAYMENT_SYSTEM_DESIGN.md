# Unified Payment System Design - SPARC Implementation

## Mission Statement
Replace the current fragmented payment system with a unified, Discord-integrated solution that reduces staff burden by 80% and simplifies payment processing from 12+ statuses to 3 clear states.

## Current System Analysis

### Problems Identified
1. **Data Fragmentation**: 3 separate JSON files with different structures
   - `orders.json` - Team claims and pending payments
   - `pending-orders.json` - Duplicate/redundant data  
   - `manual-orders.json` - Manual payment methods (Zelle, CashApp, Chime)

2. **Status Complexity**: 12+ different payment statuses
   - PENDING_PAYMENT, PENDING, PAID, VERIFIED, REJECTED, EXPIRED, CANCELED, etc.
   - Inconsistent status handling across different payment types

3. **Manual Staff Burden**: 
   - Heavy reliance on manual payment verification
   - No auto-verification for PayPal payments
   - No real-time Discord dashboard for staff

4. **Poor Integration**: 
   - No Discord channel-based management
   - Fragmented payment processing logic
   - Complex service interactions

## Target Unified System Architecture

### Core Components

#### 1. Unified Data Model
```json
{
  "id": "unique-order-id",
  "type": "team_claim|shop_purchase", 
  "status": "PENDING|PROCESSING|COMPLETED",
  "userId": "discord-user-id",
  "teamId": "team-identifier", 
  "itemKey": "item-identifier",
  "amount": 25.00,
  "paymentMethod": "paypal|zelle|cashapp|chime",
  "paymentCode": "auto-generated-code",
  "verification": {
    "autoVerified": false,
    "verifiedBy": "staff-user-id",
    "verificationMethod": "webhook|code-match|manual"
  },
  "metadata": {
    "playerName": "optional-player-name",
    "quantity": 1,
    "discordContext": {
      "guildId": "guild-id",
      "channelId": "channel-id"
    }
  },
  "timestamps": {
    "createdAt": "ISO-timestamp",
    "updatedAt": "ISO-timestamp", 
    "completedAt": "ISO-timestamp"
  }
}
```

#### 2. Simplified Status Flow
```
PENDING → Auto/Manual Verification → PROCESSING → Fulfillment → COMPLETED
```

- **PENDING**: Order created, awaiting payment
- **PROCESSING**: Payment verified, fulfillment in progress  
- **COMPLETED**: Order fulfilled and closed

#### 3. Discord Integration
- **#payment-status** (Staff Channel): Real-time dashboard with action buttons
- **#pending-transactions** (Public Channel): User-facing payment status updates
- Live embed updates with staff controls (Approve/Reject/View Receipt)

#### 4. Auto-Verification System
- PayPal webhook integration for automatic payment verification
- Payment code matching for manual methods (Zelle, CashApp, Chime)
- 80% reduction in manual staff verification workload

## Implementation Plan

### Phase 1: Foundation & Architecture
1. Create unified order structure and data models
2. Design migration scripts for existing data
3. Build core payment processing service

### Phase 2: Discord Integration  
1. Implement Discord channel dashboards
2. Create real-time embed updates
3. Add staff action buttons and workflows

### Phase 3: Auto-Verification
1. Enhance PayPal webhook processing
2. Implement payment code matching system
3. Build auto-verification logic

### Phase 4: Migration & Testing
1. Execute data migration with validation
2. Comprehensive system testing
3. Staff training and rollout

### Phase 5: Legacy Cleanup
1. Remove old payment system files
2. Clean up redundant services
3. Archive historical data safely

## Success Metrics

- ✅ Single `orders.json` file replaces 3 separate files
- ✅ 3 simple statuses replace 12+ complex ones  
- ✅ 80% reduction in manual payment verification
- ✅ Real-time Discord dashboards operational
- ✅ Auto-verification for PayPal and payment codes
- ✅ Zero data loss during migration
- ✅ Rollback capability maintained
- ✅ 90%+ test coverage of payment flows

## Risk Mitigation

### Data Safety
- Complete backup before migration
- Rollback scripts for emergency recovery
- Step-by-step validation during migration

### Service Continuity  
- Parallel operation during transition
- Gradual rollout with monitoring
- Staff training before full deployment

### Testing Coverage
- Unit tests for all payment flows
- Integration tests for Discord components
- End-to-end testing for complete workflows

---

**Generated with Claude Code**
**Co-Authored-By: Claude <noreply@anthropic.com>**