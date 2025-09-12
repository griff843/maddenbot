# 🧪 COMPREHENSIVE TESTING CHECKLIST
## Madden CFM Bot - Team Claim & Payment System

**Testing Date:** _____________  
**Testers:** Commissioner + Assistant Commissioner  
**Bot Version:** Production Ready  

---

## 📋 SECTION 1: BASIC TEAM CLAIMS (No Competition)

### Test 1.1: Successful Team Claim Flow
**Scenario:** User claims available team, pays within 24 hours
```
Steps:
1. User runs `/team claim [available-team]`
2. Bot shows payment selection with 24hr deadline
3. User selects payment method (test with PayPal first)
4. User completes payment
5. Commissioner verifies payment (if manual)

Expected Outcome:
✅ Team reserved for 24 hours
✅ Payment deadline shows correct timestamp
✅ After payment verification: Team assigned, wallet updated, user gets team role
✅ Team no longer appears in available teams list
```

### Test 1.2: Team Claim Timeout
**Scenario:** User claims team but doesn't pay within 24 hours
```
Steps:
1. User runs `/team claim [available-team]`
2. Bot shows payment selection with 24hr deadline
3. Wait for 24+ hours (or manually trigger timeout for testing)

Expected Outcome:
✅ After 24 hours: Team automatically released back to market
✅ User gets DM notification about expiration
✅ Team appears in available teams list again
✅ No wallet deduction, no role assignment
```

### Test 1.3: Payment Rejected by Commissioner
**Scenario:** User submits payment but commissioner rejects it
```
Steps:
1. User claims team and selects manual payment (Zelle/CashApp/Chime)
2. User submits fake/wrong payment screenshot
3. Commissioner clicks "Reject" on approval request

Expected Outcome:
✅ Order cancelled, team released back to market
✅ User notified of rejection
✅ Team available for others to claim
```

---

## 📋 SECTION 2: TEAM CLAIMS WITH CHALLENGES (Bid Wars)

### Test 2.1: Original Claimer Wins Bid War
**Scenario:** A claims team, B challenges, A wins bid war and pays
```
Steps:
1. User A: `/team claim [available-team]` (gets 24hr deadline)
2. User B: `/team claim [same-team]` (should trigger bid war)
3. Bid war proceeds, User A wins
4. User A gets 2hr payment deadline (replaces 24hr deadline)
5. User A pays within 2 hours

Expected Outcome:
✅ Bid war starts when B challenges A's pending claim
✅ A's 24hr deadline is cancelled when bid war starts
✅ A gets 2hr deadline after winning bid war
✅ A gets team after payment verification
✅ B gets nothing (outbid)
```

### Test 2.2: Challenger Wins Bid War
**Scenario:** A claims team, B challenges, B wins bid war and pays
```
Steps:
1. User A: `/team claim [available-team]` (gets 24hr deadline)  
2. User B: `/team claim [same-team]` (triggers bid war)
3. Bid war proceeds, User B wins
4. User B gets 2hr payment deadline
5. User B pays within 2 hours

Expected Outcome:
✅ A's original claim is cancelled when B wins
✅ B gets 2hr deadline after winning
✅ B gets team after payment verification
✅ A gets nothing (outbid)
```

### Test 2.3: Winner Doesn't Pay - Runner-up Gets Offer
**Scenario:** Bid war happens, winner doesn't pay, runner-up offered
```
Steps:
1. Trigger bid war (A vs B vs C)
2. A wins bid war, gets 2hr deadline
3. A doesn't pay within 2 hours
4. B (runner-up) gets offered the team at their last bid
5. B accepts and pays

Expected Outcome:
✅ After A's 2hr timeout: A loses claim, notified via DM
✅ B gets offer at their last bid amount (not A's winning bid)
✅ B gets 2hr deadline to pay
✅ B gets team after payment
✅ C gets nothing
```

### Test 2.4: Nobody Pays - Team Back to Market
**Scenario:** Winner and runner-up both fail to pay
```
Steps:
1. Trigger bid war (A vs B)
2. A wins, doesn't pay within 2hrs
3. B offered at their last bid, doesn't pay within 2hrs

Expected Outcome:
✅ Team returns to market as available
✅ Both A and B notified of timeout
✅ Team shows up in `/team claim` autocomplete again
```

---

## 📋 SECTION 3: SPECIAL TEAM SCENARIOS

### Test 3.1: Tier 1 Team Direct Claim (Should Fail)
**Scenario:** User tries to directly claim Tier 1 (bid-only) team
```
Steps:
1. User runs `/team claim [tier-1-team]`

Expected Outcome:
✅ Error message: "Tier 1 teams require bidding"
✅ No claim created, no deadline set
✅ Team remains available
```

### Test 3.2: Challenge Already Owned Team
**Scenario:** User challenges team owned by another user
```
Steps:
1. Ensure Team X is owned by User A
2. User B runs `/team claim [Team-X]`

Expected Outcome:
✅ Bid war starts immediately
✅ Current owner (A) notified of challenge
✅ Starting bid = team's tier price + increment
```

### Test 3.3: User Already Owns Team
**Scenario:** User tries to claim when they already own a team
```
Steps:
1. User A owns Team X
2. User A runs `/team claim [different-team]`

Expected Outcome:
✅ Error message about already owning Team X
✅ Must release current team first
✅ No new claim created
```

### Test 3.4: User Has Pending Claim
**Scenario:** User tries to claim while having pending payment
```
Steps:
1. User A claims Team X (24hr deadline active)
2. User A runs `/team claim [different-team]`

Expected Outcome:
✅ Error message about pending claim for Team X
✅ Shows time remaining on pending claim
✅ Must complete or cancel first claim
```

---

## 📋 SECTION 4: PAYMENT METHOD TESTING

### Test 4.1: PayPal Success (Automated)
**Scenario:** PayPal payment completes successfully
```
Steps:
1. User claims team, selects PayPal
2. User completes PayPal payment
3. PayPal webhook triggers

Expected Outcome:
✅ Auto-verification within minutes
✅ Team assigned automatically
✅ User gets role, wallet updated
✅ Order marked as fulfilled
```

### Test 4.2: PayPal Failure
**Scenario:** PayPal payment fails or is cancelled
```
Steps:
1. User claims team, selects PayPal
2. User cancels/fails PayPal payment

Expected Outcome:
✅ Order automatically cancelled
✅ Team released back to market
✅ User notified of cancellation
```

### Test 4.3: Manual Payment Success (Zelle/CashApp/Chime)
**Scenario:** Manual payment submitted and approved
```
Steps:
1. User claims team, selects manual method
2. User sends real payment with correct memo
3. User uploads screenshot
4. Commissioner approves payment

Expected Outcome:
✅ Payment instructions show correct recipient
✅ Commissioner gets approval notification
✅ After approval: team assigned, wallet updated
✅ User notified of successful verification
```

### Test 4.4: Manual Payment with Wrong Details
**Scenario:** Manual payment with incorrect memo/amount
```
Steps:
1. User claims team, selects manual method
2. User sends payment with wrong memo or amount
3. User uploads screenshot
4. Commissioner decides: approve or reject

Expected Outcome:
✅ Commissioner can still approve if payment identifiable
✅ Or reject if details too wrong
✅ Flexible approval system for edge cases
```

---

## 📋 SECTION 5: SYSTEM RECOVERY & EDGE CASES

### Test 5.1: Bot Restart During Pending Claim
**Scenario:** Bot restarts while user has pending 24hr claim
```
Steps:
1. User claims team (24hr deadline active)
2. Restart bot
3. Check if deadline still enforced

Expected Outcome:
✅ Timer recovers on restart
✅ Deadline still enforced correctly
✅ Automatic release still happens at correct time
✅ Console shows "Recovered X active claim timers"
```

### Test 5.2: Bot Restart During Bid War
**Scenario:** Bot restarts while bid war is active
```
Steps:
1. Start bid war between users
2. Restart bot during active bidding
3. Continue bid war

Expected Outcome:
✅ Bid war continues normally
✅ All bid timers recover correctly
✅ Payment deadlines for winners still enforced
```

### Test 5.3: Duplicate Order Prevention
**Scenario:** User tries to create multiple orders for same team
```
Steps:
1. User claims team, gets payment selection
2. User clicks payment method button multiple times rapidly

Expected Outcome:
✅ Only one order created
✅ Subsequent clicks handled gracefully
✅ No duplicate charges or claims
```

### Test 5.4: Order Cancellation by User
**Scenario:** User cancels their own order
```
Steps:
1. User claims team and creates order
2. User clicks "Cancel Order" button

Expected Outcome:
✅ Order immediately cancelled
✅ Team released back to market
✅ User can claim different team immediately
```

---

## 📋 SECTION 6: DATA INTEGRITY & WALLET TESTING

### Test 6.1: Wallet Balance Updates
**Scenario:** Verify all wallet transactions are correct
```
Steps:
1. Note user's starting wallet balance
2. User completes team claim ($X amount)
3. Check wallet balance after

Expected Outcome:
✅ Wallet balance = starting balance - $X
✅ Transaction log shows team claim entry
✅ Transaction has correct order ID reference
```

### Test 6.2: Team Ownership Consistency
**Scenario:** Verify team ownership is always consistent
```
Steps:
1. Complete various team claims and transfers
2. Check team ownership data matches user roles
3. Check available teams list is accurate

Expected Outcome:
✅ Team ownership data consistent across all storage
✅ User roles match ownership data
✅ Available teams list excludes owned/pending teams
```

### Test 6.3: Pot Total Impacts
**Scenario:** Verify team purchases affect pot totals correctly
```
Steps:
1. Note starting pot totals
2. Complete several team claims
3. Check pot total updates

Expected Outcome:
✅ Pot totals increase by exact payment amounts
✅ Failed/cancelled payments don't affect pot
✅ Refunds (if any) reduce pot totals
```

---

## 📋 SECTION 7: SHOP INTEGRATION TESTING

### Test 7.1: Shop Purchase vs Team Claim
**Scenario:** Ensure shop and team purchases don't interfere
```
Steps:
1. User claims team (pending payment)
2. Same user makes shop purchase
3. Both payments processed

Expected Outcome:
✅ Both orders tracked separately
✅ No interference between systems
✅ Both fulfill independently
```

### Test 7.2: Shop Payment Methods
**Scenario:** Test all shop payment methods still work
```
Steps:
1. Test shop purchase with PayPal
2. Test shop purchase with manual payment
3. Verify fulfillment for both

Expected Outcome:
✅ Shop PayPal integration works
✅ Shop manual payments work
✅ Items fulfilled to correct users
```

---

## 📋 SECTION 8: COMMISSIONER TOOLS & OVERSIGHT

### Test 8.1: Payment Approval Dashboard
**Scenario:** Commissioner can manage all pending payments
```
Steps:
1. Create multiple pending orders (team claims + shop)
2. Commissioner checks approval dashboard
3. Process various approvals/rejections

Expected Outcome:
✅ All pending payments visible
✅ Clear information for each order
✅ Easy approve/reject functionality
✅ Orders processed correctly after action
```

### Test 8.2: Manual Team Release
**Scenario:** Commissioner manually releases team
```
Steps:
1. User has team with pending claim
2. Commissioner manually releases team
3. Check system state

Expected Outcome:
✅ Pending claim cancelled
✅ Team immediately available
✅ User notified of manual release
✅ No wallet impact from cancellation
```

### Test 8.3: Manual Override Scenarios
**Scenario:** Commissioner overrides normal flow
```
Steps:
1. Manually approve expired payment
2. Manually assign team outside normal flow
3. Check for data consistency

Expected Outcome:
✅ System handles manual overrides gracefully
✅ Data remains consistent after overrides
✅ No conflicts with automated systems
```

---

## 🚨 CRITICAL ERROR SCENARIOS TO TEST

### Error 1: Network/Payment Service Down
- What happens if PayPal is down during payment?
- What happens if Discord is slow during critical operations?

### Error 2: Database Corruption
- How does transaction manager handle partial failures?
- Can we recover from corrupted claim data?

### Error 3: User Permission Issues  
- What if user loses Discord access during claim?
- What if bot loses permissions mid-operation?

---

## ✅ VALIDATION CHECKLIST

After each test scenario, verify:

**Data Consistency:**
- [ ] Team ownership matches user roles
- [ ] Wallet balances are accurate
- [ ] Order statuses are correct
- [ ] Available teams list is accurate

**User Experience:**
- [ ] Clear success/error messages
- [ ] Appropriate notifications sent
- [ ] Deadline timers show correctly
- [ ] Payment instructions are clear

**System Integrity:**
- [ ] No duplicate orders
- [ ] Proper error handling
- [ ] Graceful failure modes
- [ ] Logs are clear and helpful

---

## 📊 TEST RESULTS TRACKING

| Test ID | Scenario | Status | Issues Found | Notes |
|---------|----------|--------|--------------|-------|
| 1.1 | Successful Claim | ⏳ | | |
| 1.2 | Claim Timeout | ⏳ | | |
| 1.3 | Payment Rejected | ⏳ | | |
| 2.1 | Original Wins Bid | ⏳ | | |
| 2.2 | Challenger Wins | ⏳ | | |
| ... | ... | ⏳ | | |

**Legend:**
- ⏳ Not Tested
- ✅ Passed  
- ❌ Failed
- ⚠️ Issues Found

---

## 🔄 POST-TEST DATA RESET PROCEDURE

After testing is complete, the following data needs to be reset:

### User Data Reset:
- [ ] Clear griff843's purchase history
- [ ] Reset wallet balances to original amounts
- [ ] Clear test transaction logs
- [ ] Reset team ownership to pre-test state

### System Data Reset:
- [ ] Clear all pending claims
- [ ] Clear all pending orders
- [ ] Reset pot totals to correct amounts
- [ ] Clear test approval requests
- [ ] Reset bidding system state

### Verification After Reset:
- [ ] All test users have correct starting balances
- [ ] Team availability matches original state
- [ ] No pending timers or claims
- [ ] System ready for live operation

---

**IMPORTANT:** Document every issue found during testing with:
1. Exact steps to reproduce
2. Expected vs actual behavior  
3. Error messages/logs
4. Impact severity (Critical/High/Medium/Low)

This comprehensive testing will ensure the system is bulletproof before going live.