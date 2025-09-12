/**
 * Enhanced Bidding Wars System
 * 
 * Manages fair timing bidding wars with:
 * - 24-hour challenge periods after team claims
 * - 4-hour structured bidding rounds 
 * - Anti-sniping mechanisms (15-minute extensions)
 * - Configurable quiet periods
 * - Advanced participant notifications
 * 
 * Addresses current issues:
 * 1. No bidding on owned teams → Challenge system
 * 2. Unfair 1-hour random timing → Structured 4-hour rounds
 * 3. Missing counter-bid mechanism → Full bid war system
 * 4. Missing challenge periods → 24-hour challenge window
 */

const { loadData, saveData } = require('./storage');
const { tierConfig, teamUtils } = require('../data/teams');
const teamService = require('./teams');
const bidTimerManager = require('./bid-timer-manager');
const bidNotifications = require('./bid-notifications');
const config = require('../config');
const { v4: uuidv4 } = require('uuid');

// Bid war statuses
const BID_STATUS = {
  CHALLENGE_PERIOD: 'CHALLENGE_PERIOD',  // 24h window for challenges
  ACTIVE: 'ACTIVE',                      // Active bidding rounds
  FINAL_ROUND: 'FINAL_ROUND',           // Last round before end
  COMPLETED: 'COMPLETED',               // Finished with winner
  CANCELLED: 'CANCELLED'                // Cancelled by admin
};

// Bid types
const BID_TYPE = {
  CHALLENGE: 'CHALLENGE',               // Challenging current owner
  TIER1_BIDDING: 'TIER1_BIDDING',      // T1 team bidding
  COUNTER_BID: 'COUNTER_BID'           // Counter-bidding in active war
};

// Team statuses
const TEAM_STATUS = {
  AVAILABLE: 'AVAILABLE',               // Unclaimed
  OWNED: 'OWNED',                      // Owned past challenge period
  CHALLENGE_PERIOD: 'CHALLENGE_PERIOD', // In 24h challenge window
  ACTIVE_BID: 'ACTIVE_BID'             // Currently being bid on
};

class EnhancedBiddingService {
  constructor() {
    this.bidWars = loadData('enhanced-bids') || {};
    this.teamStatuses = loadData('team-statuses') || {};
    this.config = this.loadBiddingConfig();
    
    // Sync existing teams on initialization
    this.syncExistingTeams();
  }

  /**
   * Load bidding configuration with defaults
   */
  loadBiddingConfig() {
    const defaultConfig = {
      challengePeriodHours: 24,
      roundDurationHours: 4,
      antiSnipeMinutes: 15,
      maxExtensions: 3,
      maxTotalRounds: 6,
      minIncrement: 5,
      
      quietPeriods: [
        {
          name: "Night Hours",
          start: "23:00",
          end: "07:00", 
          timezone: "America/New_York",
          enabled: true
        }
      ],
      
      notificationSettings: {
        roundWarningMinutes: 60,
        finalWarningMinutes: 15,
        newBidImmediate: true
      }
    };

    const saved = loadData('bidding-config');
    return { ...defaultConfig, ...saved };
  }

  /**
   * Save bidding configuration
   */
  saveBiddingConfig(config) {
    this.config = { ...this.config, ...config };
    saveData('bidding-config', this.config);
  }

  /**
   * Sync existing teams from teams.json into the bidding system
   */
  syncExistingTeams() {
    const teams = loadData('teams') || {};
    const { tierConfig } = require('../data/teams');
    let syncCount = 0;

    for (const [teamKey, teamData] of Object.entries(teams)) {
      // Skip if already tracked in bidding system
      if (this.teamStatuses[teamKey]) {
        continue;
      }

      // Add to bidding system as OWNED (past challenge period)
      this.teamStatuses[teamKey] = {
        ownerId: teamData.ownerId,
        status: TEAM_STATUS.OWNED,
        claimedAt: teamData.claimedAt,
        price: teamData.price,
        tier: teamData.tier,
        challengeEligible: true, // Allow challenges to existing teams
        lastStatusChange: Date.now(),
        syncedFromExisting: true
      };
      
      syncCount++;
    }

    if (syncCount > 0) {
      saveData('team-statuses', this.teamStatuses);
      console.log(`🔄 Synced ${syncCount} existing teams into enhanced bidding system`);
    }
  }

  /**
   * Initialize team in challenge period after claim
   */
  async initializeChallengeperiod(teamKey, ownerId, price, tier, guild) {
    const challengeEndTime = Date.now() + (this.config.challengePeriodHours * 60 * 60 * 1000);
    
    // Update team status
    this.teamStatuses[teamKey] = {
      ownerId: ownerId,
      status: TEAM_STATUS.CHALLENGE_PERIOD,
      claimedAt: Date.now(),
      price: price,
      tier: tier,
      challengePeriodEnds: challengeEndTime,
      challengeEligible: true,
      lastStatusChange: Date.now()
    };

    saveData('team-statuses', this.teamStatuses);

    // Schedule automatic transition to OWNED if no challenges
    await bidTimerManager.scheduleChallengeEnd(teamKey, challengeEndTime, async () => {
      await this.transitionToOwned(teamKey);
    });

    console.log(`✅ Challenge period started for ${teamKey} - ends at ${new Date(challengeEndTime).toISOString()}`);
    
    return {
      success: true,
      challengeEndTime,
      status: TEAM_STATUS.CHALLENGE_PERIOD
    };
  }

  /**
   * Challenge a team currently owned or in challenge period
   */
  async challengeTeam(teamKey, challengerId, bidAmount, guild) {
    const teamStatus = this.teamStatuses[teamKey];
    
    // Validation checks
    if (!teamStatus) {
      return { success: false, error: 'Team not found or not owned' };
    }

    if (teamStatus.status === TEAM_STATUS.ACTIVE_BID) {
      return { success: false, error: 'Team already has an active bid war', existingBidId: teamStatus.bidWarId };
    }

    if (teamStatus.status === TEAM_STATUS.AVAILABLE) {
      return { success: false, error: 'Team is available for direct claim' };
    }

    if (teamStatus.ownerId === challengerId) {
      return { success: false, error: 'You cannot challenge your own team' };
    }

    // Check if challenger has existing active challenges
    const existingChallenge = this.getUserActiveChallenges(challengerId);
    if (existingChallenge.length > 0) {
      return { success: false, error: 'You already have an active challenge', existingTeam: existingChallenge[0].teamKey };
    }

    // Validate bid amount
    const tier = teamStatus.tier;
    const tierInfo = tierConfig[tier];
    const minBid = Math.max(teamStatus.price + this.config.minIncrement, tierInfo.startPrice);
    
    if (bidAmount < minBid) {
      return { success: false, error: `Minimum bid is $${minBid} (current: $${teamStatus.price} + $${this.config.minIncrement} increment)` };
    }

    // Check quiet period
    if (this.isQuietPeriod()) {
      return { success: false, error: 'Bidding is not allowed during quiet hours' };
    }

    // Create new bid war
    const bidWarId = `bidwar_${teamKey.toLowerCase()}_${Date.now()}`;
    const bidWar = await this.createBidWar({
      id: bidWarId,
      teamKey: teamKey,
      type: BID_TYPE.CHALLENGE,
      challengerId: challengerId,
      previousOwner: teamStatus.ownerId,
      startPrice: teamStatus.price,
      openingBid: bidAmount,
      tier: tier,
      guild: guild
    });

    if (!bidWar.success) {
      return bidWar;
    }

    // Update team status
    this.teamStatuses[teamKey] = {
      ...teamStatus,
      status: TEAM_STATUS.ACTIVE_BID,
      bidWarId: bidWarId,
      lastStatusChange: Date.now()
    };

    saveData('team-statuses', this.teamStatuses);

    // Cancel challenge period timer if it exists
    await bidTimerManager.cancelTimer(`challenge_${teamKey}`);

    console.log(`🔥 Challenge started: ${challengerId} challenging ${teamStatus.ownerId} for ${teamKey} with $${bidAmount}`);

    return {
      success: true,
      bidWarId: bidWarId,
      threadId: bidWar.threadId
    };
  }

  /**
   * Create new bid war
   */
  async createBidWar(params) {
    const { id, teamKey, type, challengerId, previousOwner, startPrice, openingBid, tier, guild } = params;
    
    try {
      // Create thread for bid war
      const channelId = type === BID_TYPE.TIER1_BIDDING 
        ? config.getChannel('TIER1_BIDDING_CHANNEL_ID')
        : config.getChannel('BID_WARS_CHANNEL_ID');

      const channel = guild.channels.cache.get(channelId);
      if (!channel) {
        return { success: false, error: 'Bidding channel not found' };
      }

      const threadName = `🔥 ${teamKey} Bid War`;
      const thread = await channel.threads.create({
        name: threadName,
        autoArchiveDuration: 1440, // 24 hours
        reason: `Bid war started for ${teamKey}`
      });

      const now = Date.now();
      const roundEndTime = now + (this.config.roundDurationHours * 60 * 60 * 1000);

      // Create bid war object
      const bidWar = {
        id: id,
        teamKey: teamKey,
        status: BID_STATUS.ACTIVE,
        type: type,
        
        // Timing
        startedAt: now,
        currentRoundEnds: roundEndTime,
        finalWarningAt: roundEndTime - (this.config.notificationSettings.finalWarningMinutes * 60 * 1000),
        antiSnipeExtensions: 0,
        maxExtensions: this.config.maxExtensions,
        
        // Bid Information  
        startPrice: startPrice,
        currentBid: openingBid,
        currentBidder: challengerId,
        minIncrement: this.config.minIncrement,
        previousOwner: previousOwner,
        
        // Round Management
        roundNumber: 1,
        totalRounds: this.config.maxTotalRounds,
        isQuietPeriod: this.isQuietPeriod(),
        
        // Participants
        participants: [challengerId],
        bidHistory: [{
          userId: challengerId,
          amount: openingBid,
          timestamp: now,
          type: 'OPENING_BID',
          roundNumber: 1
        }],
        
        // Notifications
        notificationsSent: {
          roundWarning: [],
          finalWarning: [],
          newBid: []
        },
        
        // Threading
        threadId: thread.id,
        channelId: channelId,
        messageIds: {}
      };

      // Add previous owner as participant if this is a challenge
      if (previousOwner && type === BID_TYPE.CHALLENGE) {
        bidWar.participants.push(previousOwner);
      }

      this.bidWars[id] = bidWar;
      saveData('enhanced-bids', this.bidWars);

      // Schedule round timer
      await bidTimerManager.scheduleRoundEnd(id, roundEndTime, async () => {
        await this.handleRoundEnd(id);
      });

      // Send initial bid war message
      await this.sendBidWarStatus(bidWar, thread);

      // Notify participants
      await bidNotifications.notifyBidWarStart(bidWar, guild);

      return {
        success: true,
        threadId: thread.id,
        bidWar: bidWar
      };

    } catch (error) {
      console.error('Error creating bid war:', error);
      return { success: false, error: 'Failed to create bid war thread' };
    }
  }

  /**
   * Place bid in active bid war
   */
  async placeBid(bidWarId, userId, amount, guild) {
    const bidWar = this.bidWars[bidWarId];
    
    if (!bidWar) {
      return { success: false, error: 'Bid war not found' };
    }

    if (bidWar.status !== BID_STATUS.ACTIVE) {
      return { success: false, error: 'Bid war is not active' };
    }

    // Validate bid amount
    const minBid = bidWar.currentBid + bidWar.minIncrement;
    if (amount < minBid) {
      return { success: false, error: `Minimum bid is $${minBid}` };
    }

    // Don't allow bidding against yourself
    if (bidWar.currentBidder === userId) {
      return { success: false, error: 'You are already the highest bidder' };
    }

    // Check quiet period
    if (this.isQuietPeriod()) {
      return { success: false, error: 'Bidding is not allowed during quiet hours' };
    }

    const now = Date.now();
    const timeUntilEnd = bidWar.currentRoundEnds - now;
    
    // Check for anti-sniping
    let needsExtension = false;
    if (timeUntilEnd <= (this.config.antiSnipeMinutes * 60 * 1000) && 
        bidWar.antiSnipeExtensions < bidWar.maxExtensions) {
      needsExtension = true;
    }

    // Update bid war
    bidWar.currentBid = amount;
    bidWar.currentBidder = userId;
    
    // Add bid to history
    bidWar.bidHistory.push({
      userId: userId,
      amount: amount,
      timestamp: now,
      type: 'COUNTER_BID',
      roundNumber: bidWar.roundNumber
    });

    // Add to participants if new
    if (!bidWar.participants.includes(userId)) {
      bidWar.participants.push(userId);
    }

    // Handle anti-sniping extension
    if (needsExtension) {
      const extensionMinutes = this.config.antiSnipeMinutes;
      bidWar.currentRoundEnds = now + (extensionMinutes * 60 * 1000);
      bidWar.antiSnipeExtensions += 1;
      bidWar.finalWarningAt = bidWar.currentRoundEnds - (this.config.notificationSettings.finalWarningMinutes * 60 * 1000);
      
      console.log(`⏰ Anti-snipe extension ${bidWar.antiSnipeExtensions}/${bidWar.maxExtensions} for ${bidWar.teamKey}`);
      
      // Reschedule timer
      await bidTimerManager.cancelTimer(`round_${bidWarId}`);
      await bidTimerManager.scheduleRoundEnd(bidWarId, bidWar.currentRoundEnds, async () => {
        await this.handleRoundEnd(bidWarId);
      });
    }

    saveData('enhanced-bids', this.bidWars);

    // Update status message
    const thread = guild.channels.cache.get(bidWar.threadId);
    if (thread) {
      await this.sendBidWarStatus(bidWar, thread);
    }

    // Notify participants
    await bidNotifications.notifyNewBid(bidWar, userId, amount, guild, needsExtension);

    console.log(`💰 New bid: ${userId} bid $${amount} on ${bidWar.teamKey}${needsExtension ? ' (ANTI-SNIPE EXTENSION)' : ''}`);

    return {
      success: true,
      currentBid: amount,
      currentBidder: userId,
      roundEnds: bidWar.currentRoundEnds,
      antiSnipeExtension: needsExtension,
      extensionNumber: bidWar.antiSnipeExtensions
    };
  }

  /**
   * Handle round end (advance to next round or complete bid war)
   */
  async handleRoundEnd(bidWarId) {
    const bidWar = this.bidWars[bidWarId];
    if (!bidWar || bidWar.status !== BID_STATUS.ACTIVE) {
      return;
    }

    console.log(`⏱️ Round ${bidWar.roundNumber} ended for ${bidWar.teamKey}`);

    // Check if we should end the bid war
    if (bidWar.roundNumber >= bidWar.totalRounds || bidWar.antiSnipeExtensions >= bidWar.maxExtensions) {
      await this.completeBidWar(bidWarId, 'max_rounds');
      return;
    }

    // Advance to next round
    bidWar.roundNumber += 1;
    bidWar.antiSnipeExtensions = 0; // Reset extensions for new round
    
    const nextRoundEnd = Date.now() + (this.config.roundDurationHours * 60 * 60 * 1000);
    bidWar.currentRoundEnds = nextRoundEnd;
    bidWar.finalWarningAt = nextRoundEnd - (this.config.notificationSettings.finalWarningMinutes * 60 * 1000);

    // Check if this is the final round
    if (bidWar.roundNumber >= bidWar.totalRounds) {
      bidWar.status = BID_STATUS.FINAL_ROUND;
    }

    saveData('enhanced-bids', this.bidWars);

    // Schedule next round end
    await bidTimerManager.scheduleRoundEnd(bidWarId, nextRoundEnd, async () => {
      await this.handleRoundEnd(bidWarId);
    });

    console.log(`🔄 Advanced to round ${bidWar.roundNumber} for ${bidWar.teamKey}`);
  }

  /**
   * Complete bid war with winner
   */
  async completeBidWar(bidWarId, reason = 'completed') {
    const bidWar = this.bidWars[bidWarId];
    if (!bidWar) {
      return { success: false, error: 'Bid war not found' };
    }

    const winner = bidWar.currentBidder;
    const winningBid = bidWar.currentBid;
    const teamKey = bidWar.teamKey;

    console.log(`🏆 Bid war completed: ${winner} wins ${teamKey} for $${winningBid} (${reason})`);

    // Transfer team ownership
    const previousOwner = bidWar.previousOwner;
    // Note: This will need to integrate with the existing team service or payment system
    // For now, we'll mark as completed and let the payment system handle the transfer

    // Update bid war status
    bidWar.status = BID_STATUS.COMPLETED;
    bidWar.completedAt = Date.now();
    bidWar.winner = winner;
    bidWar.winningBid = winningBid;
    bidWar.completionReason = reason;

    // Update team status
    if (this.teamStatuses[teamKey]) {
      this.teamStatuses[teamKey] = {
        ...this.teamStatuses[teamKey],
        status: TEAM_STATUS.OWNED, // Will be updated once payment is processed
        bidWarId: null,
        lastStatusChange: Date.now()
      };
    }

    saveData('enhanced-bids', this.bidWars);
    saveData('team-statuses', this.teamStatuses);

    // Cancel any remaining timers
    await bidTimerManager.cancelTimer(`round_${bidWarId}`);

    return {
      success: true,
      winner: winner,
      winningBid: winningBid,
      teamKey: teamKey,
      bidWarId: bidWarId
    };
  }

  /**
   * Transition team from challenge period to owned (no challenges received)
   */
  async transitionToOwned(teamKey) {
    if (this.teamStatuses[teamKey]) {
      this.teamStatuses[teamKey] = {
        ...this.teamStatuses[teamKey],
        status: TEAM_STATUS.OWNED,
        challengeEligible: false,
        lastStatusChange: Date.now()
      };
      
      saveData('team-statuses', this.teamStatuses);
      console.log(`✅ ${teamKey} transitioned to OWNED (no challenges received)`);
    }
  }

  /**
   * Check if current time is within quiet period
   */
  isQuietPeriod() {
    const now = new Date();
    
    for (const period of this.config.quietPeriods) {
      if (!period.enabled) continue;
      
      // Basic time check (can be enhanced for timezone handling)
      const startHour = parseInt(period.start.split(':')[0]);
      const endHour = parseInt(period.end.split(':')[0]);
      const currentHour = now.getHours();
      
      // Handle overnight periods (e.g., 23:00 to 07:00)
      if (startHour > endHour) {
        if (currentHour >= startHour || currentHour <= endHour) {
          return true;
        }
      } else {
        if (currentHour >= startHour && currentHour <= endHour) {
          return true;
        }
      }
    }
    
    return false;
  }

  /**
   * Get user's active challenges
   */
  getUserActiveChallenges(userId) {
    const challenges = [];
    
    Object.values(this.bidWars).forEach(bidWar => {
      if ((bidWar.status === BID_STATUS.ACTIVE || bidWar.status === BID_STATUS.FINAL_ROUND) &&
          bidWar.participants.includes(userId)) {
        challenges.push(bidWar);
      }
    });
    
    return challenges;
  }

  /**
   * Get bid war by ID
   */
  getBidWar(bidWarId) {
    return this.bidWars[bidWarId] || null;
  }

  /**
   * Get team status
   */
  getTeamStatus(teamKey) {
    return this.teamStatuses[teamKey] || null;
  }

  /**
   * Get all active bid wars
   */
  getActiveBidWars() {
    return Object.values(this.bidWars).filter(bid => 
      bid.status === BID_STATUS.ACTIVE || bid.status === BID_STATUS.FINAL_ROUND
    );
  }

  /**
   * Send bid war status message to thread
   */
  async sendBidWarStatus(bidWar, thread) {
    const { EmbedBuilder } = require('discord.js');
    const teamColor = teamUtils.getTeamColor(bidWar.teamKey);
    
    const embed = new EmbedBuilder()
      .setTitle(`${bidWar.teamKey} Bid War`)
      .setColor(teamColor)
      .addFields(
        { name: 'Current Bid', value: `$${bidWar.currentBid}`, inline: true },
        { name: 'Current Leader', value: `<@${bidWar.currentBidder}>`, inline: true },
        { name: 'Round', value: `${bidWar.roundNumber}/${bidWar.totalRounds}`, inline: true },
        { name: 'Round Ends', value: `<t:${Math.floor(bidWar.currentRoundEnds / 1000)}:R>`, inline: true },
        { name: 'Extensions Used', value: `${bidWar.antiSnipeExtensions}/${bidWar.maxExtensions}`, inline: true },
        { name: 'Min Next Bid', value: `$${bidWar.currentBid + bidWar.minIncrement}`, inline: true }
      );

    if (bidWar.previousOwner) {
      embed.addFields({ 
        name: 'Challenging', 
        value: `<@${bidWar.previousOwner}>`, 
        inline: false 
      });
    }

    const recentBids = bidWar.bidHistory
      .slice(-5)
      .reverse()
      .map(bid => `<@${bid.userId}>: $${bid.amount}`)
      .join('\n');

    if (recentBids) {
      embed.addFields({ 
        name: 'Recent Bids', 
        value: recentBids, 
        inline: false 
      });
    }

    embed.setFooter({ text: `Use /bid place ${bidWar.teamKey} <amount> to bid` });

    try {
      await thread.send({ embeds: [embed] });
    } catch (error) {
      console.error('Error sending bid war status:', error);
    }
  }

  /**
   * Admin function: Force end bid war
   */
  async forceEndBidWar(bidWarId, reason = 'admin_force') {
    return await this.completeBidWar(bidWarId, reason);
  }

  /**
   * Admin function: Cancel bid war
   */
  async cancelBidWar(bidWarId, reason = 'admin_cancel') {
    const bidWar = this.bidWars[bidWarId];
    if (!bidWar) {
      return { success: false, error: 'Bid war not found' };
    }

    bidWar.status = BID_STATUS.CANCELLED;
    bidWar.cancelledAt = Date.now();
    bidWar.cancellationReason = reason;

    // Restore original team status
    const teamKey = bidWar.teamKey;
    if (this.teamStatuses[teamKey]) {
      this.teamStatuses[teamKey] = {
        ...this.teamStatuses[teamKey],
        status: TEAM_STATUS.OWNED,
        bidWarId: null,
        lastStatusChange: Date.now()
      };
    }

    saveData('enhanced-bids', this.bidWars);
    saveData('team-statuses', this.teamStatuses);

    await bidTimerManager.cancelTimer(`round_${bidWarId}`);

    console.log(`❌ Bid war cancelled: ${bidWarId} (${reason})`);

    return { success: true, bidWarId: bidWarId };
  }
}

module.exports = new EnhancedBiddingService();