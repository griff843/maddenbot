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
   * Start team reservation process (Tier 2-4 teams)
   * Creates 2-hour challenge window before payment
   */
  async startTeamReservation(userId, teamName, price, tier, guild) {
    const claimId = this.generateClaimId();
    const claimData = {
      id: claimId,
      userId: userId,
      teamName: teamName,
      price: price,
      tier: tier,
      status: 'reserved',
      claimedAt: Date.now(),
      challengeDeadline: Date.now() + (2 * 60 * 60 * 1000), // 2 hours challenge window
      guildId: guild.id
    };

    // Save pending claim
    this.pendingClaims[claimId] = claimData;
    saveData('pending-claims', this.pendingClaims);

    // Set 2-hour challenge window timer
    const timer = setTimeout(async () => {
      await this.handleChallengeWindowExpiry(claimId, guild);
    }, 2 * 60 * 60 * 1000);

    this.claimTimers.set(claimId, timer);

    console.log(`🔒 Team reserved: ${teamName} by ${userId} (2h challenge window)`);
    return { success: true, claimId, challengeDeadline: claimData.challengeDeadline };
  }

  /**
   * Legacy method for backward compatibility (direct payment flow)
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
   * Handle challenge window expiry - move to payment phase
   */
  async handleChallengeWindowExpiry(claimId, guild) {
    const claim = this.pendingClaims[claimId];
    if (!claim || claim.status !== 'reserved') return;

    // Move to payment phase with 24-hour deadline
    claim.status = 'pending_payment';
    claim.paymentDeadline = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
    claim.challengeWindowExpiredAt = Date.now();
    
    this.pendingClaims[claimId] = claim;
    saveData('pending-claims', this.pendingClaims);

    // Clear challenge timer
    this.claimTimers.delete(claimId);

    // Set 24-hour payment timer
    const paymentTimer = setTimeout(async () => {
      await this.handleClaimTimeout(claimId, guild);
    }, 24 * 60 * 60 * 1000);

    this.claimTimers.set(claimId, paymentTimer);

    // Create payment UI and send to user via DM
    try {
      const user = await guild.client.users.fetch(claim.userId);
      const { EmbedBuilder } = require('discord.js');
      const { teamUtils } = require('../data/teams');
      const ShopEmbeds = require('../utils/shop-embeds');
      const config = require('../config');

      // Create payment embed
      const embed = new EmbedBuilder()
        .setTitle(`🎉 ${claim.teamName} - Payment Required`)
        .setDescription(`**Congratulations!** No one challenged your claim for **${claim.teamName}**.\n\nYou now have **24 hours** to complete payment to secure your team.`)
        .setColor(teamUtils.getTeamColor(claim.teamName))
        .setThumbnail(teamUtils.getTeamLogo(claim.teamName))
        .addFields(
          { name: '🏈 Team', value: claim.teamName, inline: true },
          { name: '💰 Price', value: `$${claim.price}`, inline: true },
          { name: '⏰ Payment Deadline', value: `<t:${Math.floor(claim.paymentDeadline / 1000)}:F>`, inline: false }
        )
        .addFields({
          name: '💳 Payment Options',
          value: [
            '🟢 **PayPal (Recommended)** - Instant processing, automated approval',
            '🟡 **Zelle** - Manual verification, 1-24 hour processing',
            '🟡 **Chime Pay Anyone** - Manual verification, 1-24 hour processing', 
            '🟡 **Cash App P2P** - Manual verification, 1-24 hour processing'
          ].join('\n'),
          inline: false
        });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) - Team Claim Payment' });
      } else {
        embed.setFooter({ text: 'Select your preferred payment method below' });
      }

      // Create order context for button IDs (team claims use special format with claim ID)
      const orderContext = `TEAM_CLAIM_${claim.teamName}_${claim.price}_${claimId}_${claim.userId}`;
      const buttons = ShopEmbeds.createPaymentMethodButtons(orderContext);
      
      await user.send({
        embeds: [embed],
        components: buttons
      });

      console.log(`💰 Team claim moving to payment: ${claim.teamName} by ${claim.userId} - Payment UI sent`);
    } catch (error) {
      console.error('Failed to send payment UI to user:', error);
      
      // Fallback to simple notification
      try {
        const user = await guild.client.users.fetch(claim.userId);
        await user.send({
          content: `🎉 **Team Claim Successful!**\n\nNo one challenged your claim for **${claim.teamName}**!\n\nYou now have **24 hours** to complete payment. Use \`/team claim ${claim.teamName}\` to pay.`
        });
      } catch (fallbackError) {
        console.error('Failed to send fallback notification:', fallbackError);
      }
    }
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
   * Start bid war from reserved team (when challenged)
   */
  async startBidWarFromReservation(claimId, challengerId, guild) {
    const claim = this.pendingClaims[claimId];
    if (!claim || claim.status !== 'reserved') {
      return { success: false, error: 'Invalid or expired reservation' };
    }

    // Cancel the reservation
    claim.status = 'challenged';
    claim.challengedAt = Date.now();
    claim.challengerId = challengerId;
    
    this.pendingClaims[claimId] = claim;
    saveData('pending-claims', this.pendingClaims);

    // Clear challenge timer
    const timer = this.claimTimers.get(claimId);
    if (timer) {
      clearTimeout(timer);
      this.claimTimers.delete(claimId);
    }

    console.log(`⚔️ Bid war started from reservation: ${claim.teamName}`);
    return { success: true, originalClaimerId: claim.userId, teamName: claim.teamName, price: claim.price, tier: claim.tier };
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
   * Check if team is currently being claimed or reserved
   */
  isTeamBeingClaimed(teamName) {
    return Object.values(this.pendingClaims).some(claim => 
      claim.teamName === teamName && (claim.status === 'pending_payment' || claim.status === 'reserved')
    );
  }

  /**
   * Check if team is in reservation period (challengeable)
   */
  isTeamReserved(teamName) {
    return Object.values(this.pendingClaims).some(claim => 
      claim.teamName === teamName && claim.status === 'reserved'
    );
  }

  /**
   * Get pending claim by team name
   */
  getPendingClaimByTeam(teamName) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.teamName === teamName && (claim.status === 'pending_payment' || claim.status === 'reserved')
    );
  }

  /**
   * Get reserved claim by team name
   */
  getReservedClaimByTeam(teamName) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.teamName === teamName && claim.status === 'reserved'
    );
  }

  /**
   * Get user's pending claim (any active status)
   */
  getUserPendingClaim(userId) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.userId === userId && (claim.status === 'pending_payment' || claim.status === 'reserved')
    );
  }

  /**
   * Get user's active claim (for one-at-a-time validation)
   */
  getUserActiveClaim(userId) {
    return Object.values(this.pendingClaims).find(claim => 
      claim.userId === userId && ['pending_payment', 'reserved'].includes(claim.status)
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