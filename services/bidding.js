const { loadData, saveData } = require('./storage');
const { tierConfig, teamUtils } = require('../data/teams');
const teamService = require('./teams');
const config = require('../config');

class BiddingService {
  constructor() {
    this.activeBids = loadData('bids') || {};
    this.bidTimers = new Map();
  }

  /**
   * Start a bid war for a team
   */
  async startBidWar(teamKey, initiatorId, guild, channelType = 'BID_WARS') {
    const teamName = teamKey;
    const tier = teamService.getTeamTier(teamName);
    const tierInfo = teamService.getTierConfig(tier);
    
    if (!tierInfo) {
      return { success: false, error: 'Invalid team tier' };
    }

    // Check if bid already exists
    if (this.activeBids[teamName]) {
      return { success: false, error: 'Bid war already active for this team' };
    }

    const channelId = channelType === 'TIER1_BIDDING' 
      ? config.getChannel('TIER1_BIDDING_CHANNEL_ID')
      : config.getChannel('BID_WARS_CHANNEL_ID');

    if (!channelId) {
      return { success: false, error: `${channelType} channel not configured` };
    }

    const channel = guild.channels.cache.get(channelId);
    if (!channel) {
      return { success: false, error: 'Bidding channel not found' };
    }

    // Create thread for bid war
    const threadName = `${teamName} Bid War`;
    const thread = await channel.threads.create({
      name: threadName,
      autoArchiveDuration: 1440, // 24 hours
      reason: `Bid war started for ${teamName}`
    });

    const bidData = {
      teamKey: teamName,
      tier: tier,
      threadId: thread.id,
      channelId: channelId,
      startPrice: tierInfo.startPrice,
      currentBid: tierInfo.startPrice,
      currentBidder: initiatorId,
      minIncrement: tierInfo.minIncrement,
      timeoutHours: tierInfo.timeoutHours,
      startedAt: Date.now(),
      expiresAt: Date.now() + (tierInfo.timeoutHours * 60 * 60 * 1000),
      participants: [initiatorId],
      bidHistory: [{
        userId: initiatorId,
        amount: tierInfo.startPrice,
        timestamp: Date.now()
      }]
    };

    this.activeBids[teamName] = bidData;
    saveData('bids', this.activeBids);

    // Send initial bid war instructions
    await thread.send({
      content: `🔥 **Bid War Started for ${teamName}!**\n\n` +
               `**Quick Bidding Instructions:**\n` +
               `• Type \`!${tierInfo.startPrice + tierInfo.minIncrement}\` or higher to bid\n` +
               `• Example: \`!55\` places a $55 bid\n` +
               `• Type \`!status\` to check current bid\n` +
               `• Type \`!help\` for more commands\n\n` +
               `**Current Status:**\n` +
               `Starting bid: **$${tierInfo.startPrice}**\n` +
               `Minimum increment: **$${tierInfo.minIncrement}**\n` +
               `Current leader: <@${initiatorId}>\n` +
               `Next minimum bid: **$${tierInfo.startPrice + tierInfo.minIncrement}**\n\n` +
               `⏰ Bid war ends in ${tierInfo.timeoutHours} hours or when no new bids for 2 hours.`
    });

    // Set timeout timer
    this.setBidTimer(teamName, bidData.expiresAt);

    return {
      success: true,
      threadId: thread.id,
      bidData: bidData
    };
  }

  /**
   * Place a bid on a team
   */
  async placeBid(teamKey, userId, amount) {
    const teamName = teamKey;
    const bidData = this.activeBids[teamName];

    if (!bidData) {
      return { success: false, error: 'No active bid war for this team' };
    }

    // Validate bid amount
    const minBid = bidData.currentBid + bidData.minIncrement;
    if (amount < minBid) {
      return { 
        success: false, 
        error: `Minimum bid is $${minBid} (current: $${bidData.currentBid} + $${bidData.minIncrement} increment)` 
      };
    }

    // Don't allow bidding against yourself
    if (bidData.currentBidder === userId) {
      return { success: false, error: 'You are already the highest bidder' };
    }

    // Update bid data
    bidData.currentBid = amount;
    bidData.currentBidder = userId;
    bidData.bidHistory.push({
      userId: userId,
      amount: amount,
      timestamp: Date.now()
    });

    // Add to participants if not already included
    if (!bidData.participants.includes(userId)) {
      bidData.participants.push(userId);
    }

    // Extend timer (auto-extend on new bid)
    const newExpiry = Date.now() + (bidData.timeoutHours * 60 * 60 * 1000);
    bidData.expiresAt = newExpiry;

    saveData('bids', this.activeBids);

    // Reset timer
    this.setBidTimer(teamName, newExpiry);

    return {
      success: true,
      currentBid: amount,
      currentBidder: userId,
      expiresAt: newExpiry
    };
  }

  /**
   * Get bid status for a team
   */
  getBidStatus(teamKey) {
    return this.activeBids[teamKey] || null;
  }

  /**
   * Close bid war (manual or automatic)
   */
  async closeBidWar(teamKey, guild, reason = 'timeout') {
    const teamName = teamKey;
    const bidData = this.activeBids[teamName];

    if (!bidData) {
      return { success: false, error: 'No active bid war for this team' };
    }

    const winner = bidData.currentBidder;
    const winningBid = bidData.currentBid;

    // Transfer team to winner
    const currentOwner = teamService.getTeamOwnership()[teamName]?.ownerId;
    await teamService.transferTeam(currentOwner, winner, teamName, winningBid, guild);

    // Clean up
    delete this.activeBids[teamName];
    this.clearBidTimer(teamName);
    saveData('bids', this.activeBids);

    return {
      success: true,
      winner: winner,
      winningBid: winningBid,
      reason: reason,
      threadId: bidData.threadId
    };
  }

  /**
   * Set bid timer for automatic closure
   */
  setBidTimer(teamKey, expiresAt) {
    // Clear existing timer
    this.clearBidTimer(teamKey);

    const timeUntilExpiry = expiresAt - Date.now();
    if (timeUntilExpiry <= 0) return;

    const timer = setTimeout(async () => {
      console.log(`Bid timer expired for ${teamKey}`);
      // This would need access to the guild object
      // In practice, this should be handled by a periodic check or webhook
    }, timeUntilExpiry);

    this.bidTimers.set(teamKey, timer);
  }

  /**
   * Clear bid timer
   */
  clearBidTimer(teamKey) {
    const timer = this.bidTimers.get(teamKey);
    if (timer) {
      clearTimeout(timer);
      this.bidTimers.delete(teamKey);
    }
  }

  /**
   * Get all active bid wars
   */
  getActiveBids() {
    return { ...this.activeBids };
  }

  /**
   * Check for expired bids (called periodically)
   */
  getExpiredBids() {
    const now = Date.now();
    const expired = [];

    Object.keys(this.activeBids).forEach(teamKey => {
      const bidData = this.activeBids[teamKey];
      if (bidData.expiresAt <= now) {
        expired.push({
          teamKey: teamKey,
          bidData: bidData
        });
      }
    });

    return expired;
  }

  /**
   * Format bid history for display
   */
  formatBidHistory(teamKey, limit = 10) {
    const bidData = this.activeBids[teamKey];
    if (!bidData) return [];

    return bidData.bidHistory
      .slice(-limit)
      .reverse()
      .map(bid => ({
        userId: bid.userId,
        amount: bid.amount,
        timestamp: bid.timestamp,
        timeAgo: this.formatTimeAgo(bid.timestamp)
      }));
  }

  /**
   * Format time ago helper
   */
  formatTimeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    
    return new Date(timestamp).toLocaleDateString();
  }

  /**
   * Format time remaining
   */
  formatTimeRemaining(expiresAt) {
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) return 'EXPIRED';
    
    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
    
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }
}

module.exports = new BiddingService();