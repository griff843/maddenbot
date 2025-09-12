/**
 * Team Claim Manager
 * Handles proper team claim flow with payment deadlines
 */

const { loadData, saveData } = require('./storage');
const TransactionManager = require('./transaction-manager');

class TeamClaimManager {
  constructor() {
    this.pendingClaims = loadData('pending-claims') || {};
    this.claimTimers = new Map();
  }

  /**
   * Start team claim process (doesn't assign team yet)
   */
  async startTeamClaim(userId, teamName, price, tier, guild) {
    const claimId = this.generateClaimId();
    const claimData = {
      id: claimId,
      userId: userId,
      teamName: teamName,
      price: price,
      tier: tier,
      status: 'pending_payment',
      claimedAt: Date.now(),
      paymentDeadline: Date.now() + (24 * 60 * 60 * 1000), // 24 hours
      guildId: guild.id
    };

    // Save pending claim
    this.pendingClaims[claimId] = claimData;
    saveData('pending-claims', this.pendingClaims);

    // Set 24-hour timer
    const timer = setTimeout(async () => {
      await this.handleClaimTimeout(claimId, guild);
    }, 24 * 60 * 60 * 1000);

    this.claimTimers.set(claimId, timer);

    console.log(`⏰ Team claim started: ${teamName} by ${userId} (24h deadline)`);
    return { success: true, claimId, paymentDeadline: claimData.paymentDeadline };
  }

  /**
   * Handle claim timeout (team back on market)
   */
  async handleClaimTimeout(claimId, guild) {
    const claim = this.pendingClaims[claimId];
    if (!claim || claim.status !== 'pending_payment') return;

    // Mark as expired
    claim.status = 'expired';
    claim.expiredAt = Date.now();
    
    this.pendingClaims[claimId] = claim;
    saveData('pending-claims', this.pendingClaims);

    // Clean up timer
    this.claimTimers.delete(claimId);

    // Notify user about expiration
    try {
      const user = await guild.client.users.fetch(claim.userId);
      await user.send({
        content: `⏰ **Team Claim Expired**\n\nYour claim for **${claim.teamName}** has expired due to non-payment within 24 hours.\n\nThe team is now back on the market for others to claim.`
      });
    } catch (error) {
      console.error('Failed to notify user about claim expiration:', error);
    }

    console.log(`⏰ Team claim expired: ${claim.teamName} by ${claim.userId}`);
  }

  /**
   * Complete claim after payment verification
   */
  async completeTeamClaim(claimId, guild) {
    const claim = this.pendingClaims[claimId];
    if (!claim || claim.status !== 'pending_payment') {
      return { success: false, error: 'Invalid or expired claim' };
    }

    // Use transaction manager for safe team assignment
    const result = await TransactionManager.claimTeamTransaction(
      claim.userId,
      claim.teamName,
      {
        ownerId: claim.userId,
        claimedAt: Date.now(),
        price: claim.price,
        tier: claim.tier,
        paidAt: Date.now()
      },
      guild
    );

    if (result.success) {
      // Mark claim as completed
      claim.status = 'completed';
      claim.completedAt = Date.now();
      this.pendingClaims[claimId] = claim;
      saveData('pending-claims', this.pendingClaims);

      // Clear timer
      const timer = this.claimTimers.get(claimId);
      if (timer) {
        clearTimeout(timer);
        this.claimTimers.delete(claimId);
      }

      console.log(`✅ Team claim completed: ${claim.teamName} by ${claim.userId}`);
    }

    return result;
  }

  /**
   * Cancel claim (for bid wars or manual cancellation)
   */
  cancelClaim(claimId) {
    const claim = this.pendingClaims[claimId];
    if (!claim) return false;

    claim.status = 'cancelled';
    claim.cancelledAt = Date.now();
    this.pendingClaims[claimId] = claim;
    saveData('pending-claims', this.pendingClaims);

    // Clear timer
    const timer = this.claimTimers.get(claimId);
    if (timer) {
      clearTimeout(timer);
      this.claimTimers.delete(claimId);
    }

    return true;
  }

  /**
   * Check if team is currently being claimed
   */
  isTeamBeingClaimed(teamName) {
    return Object.values(this.pendingClaims).some(claim => 
      claim.teamName === teamName && claim.status === 'pending_payment'
    );
  }

  /**
   * Get pending claim by team name
   */
  getPendingClaimByTeam(teamName) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.teamName === teamName && claim.status === 'pending_payment'
    );
  }

  /**
   * Get user's pending claim
   */
  getUserPendingClaim(userId) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.userId === userId && claim.status === 'pending_payment'
    );
  }

  /**
   * Get claim by ID
   */
  getClaim(claimId) {
    return this.pendingClaims[claimId];
  }

  /**
   * Generate unique claim ID
   */
  generateClaimId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `CLAIM-${random}${timestamp.slice(-4).toUpperCase()}`;
  }

  /**
   * Get remaining time for claim
   */
  getClaimTimeRemaining(claimId) {
    const claim = this.pendingClaims[claimId];
    if (!claim || claim.status !== 'pending_payment') return 0;

    return Math.max(0, claim.paymentDeadline - Date.now());
  }

  /**
   * Get all pending claims (for admin dashboard)
   */
  getAllPendingClaims() {
    return Object.values(this.pendingClaims).filter(claim => 
      claim.status === 'pending_payment'
    );
  }

  /**
   * Initialize recovery of timers on bot restart
   */
  async initializeTimers(client) {
    const pendingClaims = Object.values(this.pendingClaims).filter(claim => 
      claim.status === 'pending_payment'
    );

    let recoveredCount = 0;

    for (const claim of pendingClaims) {
      const timeRemaining = this.getClaimTimeRemaining(claim.id);
      
      if (timeRemaining > 0) {
        // Set timer for remaining time
        const timer = setTimeout(async () => {
          const guild = await client.guilds.fetch(claim.guildId);
          await this.handleClaimTimeout(claim.id, guild);
        }, timeRemaining);

        this.claimTimers.set(claim.id, timer);
        
        const hoursLeft = Math.ceil(timeRemaining / (1000 * 60 * 60));
        console.log(`⏰ Recovered claim timer: ${claim.teamName} (${hoursLeft}h remaining)`);
        recoveredCount++;
      } else {
        // Timer already expired, mark as expired
        claim.status = 'expired';
        claim.expiredAt = Date.now();
      }
    }

    if (recoveredCount > 0) {
      saveData('pending-claims', this.pendingClaims);
      console.log(`✅ Recovered ${recoveredCount} active claim timers`);
    }
  }

  /**
   * Cleanup old claims
   */
  cleanup() {
    const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
    let cleanedCount = 0;

    Object.keys(this.pendingClaims).forEach(claimId => {
      const claim = this.pendingClaims[claimId];
      if ((claim.completedAt && claim.completedAt < oneWeekAgo) ||
          (claim.expiredAt && claim.expiredAt < oneWeekAgo) ||
          (claim.cancelledAt && claim.cancelledAt < oneWeekAgo)) {
        delete this.pendingClaims[claimId];
        cleanedCount++;
      }
    });

    if (cleanedCount > 0) {
      saveData('pending-claims', this.pendingClaims);
      console.log(`🧹 Cleaned up ${cleanedCount} old team claims`);
    }
  }
}

module.exports = new TeamClaimManager();