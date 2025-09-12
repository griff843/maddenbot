# Phase 1 User Guide - How to Use the New Commissioner System

## 🚀 Quick Start - Testing the System

### Step 1: Start the Bot
```bash
cd madden-bot
npm start
```

### Step 2: Test Basic Functionality First
Before testing new features, ensure core functionality works:

1. **Test Shop Commands:**
   - `/shop` - Should show the store
   - Try purchasing a small item to create a transaction

2. **Test Player Commands:**
   - `/my-purchases` - Should show transaction history

3. **Test Commissioner Commands (Admin Only):**
   - `/commissioner pending-payments` - Should show awaiting verification
   - `/commissioner pending-implementations` - Should show ready to implement

## 🎯 Phase 1 New Features Testing

### A. Trust Level System Testing

#### 1. Check Trust Level Statistics
```
/commissioner trust-levels
```
**Expected Result:** Shows breakdown of NEW/TRUSTED/VIP players with percentages and auto-approval stats.

#### 2. Check Specific User Trust Profile
```
/commissioner user-trust-profile @username
```
**Expected Result:** Detailed trust profile showing:
- Trust level (NEW/TRUSTED/VIP with emoji)
- Purchase history and total spent
- Auto-approval benefits
- Progress to next level

#### 3. Test Auto-Approval Detection
Create transactions with different user types:
- **New Player + $15 purchase** → Should NOT be auto-approval eligible
- **Trusted Player + $20 purchase** → Should BE auto-approval eligible
- **VIP Player + $75 purchase** → Should BE auto-approval eligible
- **VIP Player + $150 purchase** → Should NOT be auto-approval eligible (over $100 limit)

### B. SLA Tracking & Reporting

#### 1. SLA Performance Report
```
/commissioner sla-report
```
**Expected Result:** Shows:
- SLA compliance percentage
- Active/completed/overdue transaction counts
- Average processing times
- List of overdue transactions (if any)

#### 2. Overdue Transaction Alerts
```
/commissioner overdue
```
**Expected Result:** 
- List of transactions needing immediate attention
- Priority sorted by value and urgency
- Bulk action buttons for processing

### C. Priority Queue System

#### 1. View Priority Queue
```
/commissioner priority-queue
```
**Expected Result:** Shows:
- Queue statistics (high/medium/low priority breakdown)
- Trust level distribution (VIP/Trusted/New)
- Recommended processing order
- Action buttons for bulk operations

#### 2. Test Priority Scoring
Create various transactions and check how they're prioritized:
- High-value transactions should score higher
- VIP players should get priority access
- Older transactions should get urgency bonuses

### D. Bulk Operations Testing

#### 1. Auto-Approval Processing
```
/commissioner process-auto-approvals
```
**Expected Result:**
- Processes all eligible trusted/VIP player transactions
- Shows count of auto-approved items
- Moves transactions to IMPLEMENTING status
- Sends notifications to affected players

#### 2. Bulk Payment Verification
From any overdue or priority queue view, click:
- **"⚡ Bulk Verify Payments"** button
- **"⚡ Process All (Skip Implementation)"** button

**Expected Result:**
- Bulk processes multiple transactions at once
- Shows success/failure counts
- Updates transaction statuses appropriately

## 📋 Complete Workflow Testing

### Scenario 1: New Player Purchase
1. **Player creates transaction** (should be manual verification)
2. **Player submits payment proof**
3. **Commissioner verifies payment**
4. **Commissioner implements upgrade**
5. **Transaction marked complete**

### Scenario 2: Trusted Player Purchase (Under $25)
1. **Player creates transaction** (should be flagged for auto-approval)
2. **Commissioner runs auto-approval** → Should skip to implementation
3. **Commissioner implements upgrade**
4. **Transaction marked complete**

### Scenario 3: VIP Player Purchase (Under $100)
1. **Player creates transaction** (should be flagged for auto-approval)
2. **Auto-approval processes immediately** → Goes to implementation queue
3. **Commissioner implements upgrade** (gets priority)
4. **Transaction marked complete**

### Scenario 4: High-Value Purchase ($50+)
1. **Transaction created** → Should appear in priority queue
2. **SLA tracking** → Should have tighter deadlines (1hr payment, 12hr implementation)
3. **Commissioner processes** → Should see priority indicators

## 🧪 Test Script Usage

### Run Automated Tests
```bash
node test-phase1-features.js
```

This creates test data and validates:
- Trust level calculations
- Auto-approval detection
- SLA tracking
- Priority scoring
- Auto-approval processing

**Expected Output:**
- All tests should show ✅ (green checkmarks)
- Trust levels: NEW/TRUSTED/VIP should calculate correctly
- Auto-approval flags should match expectations
- Priority queue should organize transactions properly

## 🔍 What to Look For

### ✅ Success Indicators
- **Trust Levels:** Users show correct NEW/TRUSTED/VIP status based on history
- **Auto-Approval:** Eligible transactions get processed without manual steps
- **SLA Reports:** Show realistic compliance percentages and processing times
- **Priority Queue:** High-value and VIP transactions appear at top
- **Bulk Operations:** Process multiple transactions efficiently
- **Notifications:** Players receive appropriate status updates

### ❌ Warning Signs
- **Circular Dependency Errors:** Should not occur (we fixed this)
- **Wrong Trust Levels:** Check transaction history calculations
- **Auto-Approval Mistakes:** Verify price limits and trust requirements
- **Missing Buttons:** New commands should show action buttons
- **Database Errors:** Check if storage files are being created properly

## 📊 Monitoring Dashboard

### Key Metrics to Track
1. **Trust Level Distribution:**
   - How many users in each tier?
   - Are users progressing through levels?

2. **Auto-Approval Usage:**
   - How many transactions get auto-processed?
   - Any false positives/negatives?

3. **SLA Performance:**
   - Are we meeting 2hr/24hr targets?
   - Which transactions are going overdue?

4. **Commissioner Efficiency:**
   - Reduction in manual verification steps
   - Time savings from bulk operations

### Usage Analytics
Check these periodically:
```
/commissioner trust-levels     # User distribution
/commissioner sla-report       # Performance metrics  
/commissioner priority-queue   # Processing efficiency
/commissioner overdue          # Problem identification
```

## 🔄 Daily Operations

### For Commissioners
**Morning Routine:**
1. `/commissioner overdue` - Check urgent items
2. `/commissioner process-auto-approvals` - Process trusted players
3. `/commissioner priority-queue` - See today's recommended workflow

**Throughout Day:**
- Use bulk operations when multiple payments pending
- Check SLA report if processing seems slow
- Monitor trust level progression of active players

**Evening Review:**
- Check SLA compliance
- Review any failed auto-approvals
- Plan for next day's priorities

### For Players
**New Experience:**
- Trusted players get faster processing (auto-approval up to $25)
- VIP players get premium service (auto-approval up to $100 + priority)
- All players get better status visibility and notifications

## 🆘 Troubleshooting

### Common Issues

**1. "Commands not showing up"**
- Restart bot: `Ctrl+C` then `npm start`
- Check bot has admin permissions
- Verify you have Administrator role

**2. "Auto-approval not working"**
- Check user's transaction history
- Verify trust level calculation with `/commissioner user-trust-profile`
- Ensure transaction amount is within limits

**3. "SLA showing wrong data"**
- SLA tracks from creation/submission timestamps
- Check transaction status history
- Verify system clock is correct

**4. "Priority queue seems wrong"**
- Priority is based on: value + trust + age + status
- VIP players always get priority queue access
- High-value ($50+) transactions get bonus points

### Emergency Procedures
If something goes wrong, use the rollback plan:
```bash
# Quick rollback to previous version
git reset --hard [SAFETY_CHECKPOINT_COMMIT]
npm start
```

See `docs/phase1-rollback-plan.md` for detailed recovery procedures.

---

**Ready to Test?** Start with the basic commands above and work through each scenario. The system is designed to be intuitive for commissioners while providing powerful automation behind the scenes!