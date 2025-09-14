const { loadData, saveData } = require('./storage');
const config = require('../config');

class WalletService {
  constructor() {
    this.prizePool = loadData('prizepool') || { total: 0, contributions: [] };
  }

  /**
   * Add contribution to prize pool
   */
  addToPrizePool(userId, amount, reason, teamKey = null) {
    const contribution = {
      userId: userId,
      amount: amount,
      reason: reason,
      teamKey: teamKey,
      timestamp: Date.now()
    };

    this.prizePool.total += amount;
    this.prizePool.contributions.push(contribution);

    saveData('prizepool', this.prizePool);

    return contribution;
  }

  /**
   * Get prize pool total
   */
  getPrizePoolTotal() {
    return this.prizePool.total;
  }

  /**
   * Get recent contributions
   */
  getRecentContributions(limit = 5) {
    return this.prizePool.contributions
      .slice(-limit)
      .reverse()
      .map(contribution => ({
        ...contribution,
        timeAgo: this.formatTimeAgo(contribution.timestamp)
      }));
  }

  /**
   * Get user's contributions
   */
  getUserContributions(userId) {
    return this.prizePool.contributions
      .filter(c => c.userId === userId)
      .reduce((total, c) => total + c.amount, 0);
  }

  /**
   * Get all contributions by user
   */
  getContributionsByUser() {
    const byUser = {};
    
    this.prizePool.contributions.forEach(contribution => {
      if (!byUser[contribution.userId]) {
        byUser[contribution.userId] = 0;
      }
      byUser[contribution.userId] += contribution.amount;
    });

    return Object.entries(byUser)
      .map(([userId, total]) => ({ userId, total }))
      .sort((a, b) => b.total - a.total);
  }

  /**
   * Get user spending breakdown
   */
  getUserSpending(userId) {
    // Get team purchase data
    const users = loadData('users') || {};
    const teams = loadData('teams') || {};
    const user = users[userId];
    
    let teamCost = 0;
    if (user?.teamKey && teams[user.teamKey]) {
      teamCost = teams[user.teamKey].price || 0;
    }

    // Get dev shop purchases
    const purchases = loadData('purchases') || [];
    const userPurchases = purchases.filter(p => p.userId === userId);
    const devShopTotal = userPurchases.reduce((sum, p) => sum + p.price, 0);

    // Get user contributions to prize pool
    const contributions = this.getUserContributions(userId);

    return {
      teamCost: teamCost,
      devShopSpending: devShopTotal,
      totalSpending: teamCost + devShopTotal,
      contributions: contributions,
      purchases: userPurchases,
      teamKey: user?.teamKey || null
    };
  }

  /**
   * Create spending receipt
   */
  async createReceipt(guild, transaction) {
    const receiptChannelId = config.getChannel('RECEIPTS_CHANNEL_ID');
    if (!receiptChannelId) return;

    const receiptChannel = guild.channels.cache.get(receiptChannelId);
    if (!receiptChannel) return;

    // Import teamUtils for team-specific branding
    const { teamUtils } = require('../data/teams');
    
    // Determine color and logo based on team or use defaults
    let embedColor = 0x0099FF; // Default blue
    let thumbnailUrl = null;
    
    if (transaction.teamKey) {
      embedColor = teamUtils.getTeamColor(transaction.teamKey);
      thumbnailUrl = teamUtils.getTeamLogo(transaction.teamKey);
    }

    const embed = {
      title: '📄 Transaction Receipt',
      color: embedColor,
      fields: [
        {
          name: 'User',
          value: `<@${transaction.userId}>`,
          inline: true
        },
        {
          name: 'Amount',
          value: `$${transaction.amount}`,
          inline: true
        },
        {
          name: 'Type',
          value: transaction.type,
          inline: true
        }
      ],
      timestamp: new Date().toISOString()
    };

    // Add team logo as thumbnail if available
    if (thumbnailUrl) {
      embed.thumbnail = { url: thumbnailUrl };
    }

    if (transaction.teamKey) {
      embed.fields.push({
        name: 'Team',
        value: `${transaction.teamKey}`,
        inline: true
      });
    }

    if (transaction.items) {
      embed.fields.push({
        name: 'Items',
        value: transaction.items.join('\n'),
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.footer = { text: '(TEST MODE)' };
    }

    // Ping commissioner role
    const commissionerRole = config.getCommissionerRoleId();
    
    try {
      await receiptChannel.send({
        content: commissionerRole ? `<@&${commissionerRole}>` : null,
        embeds: [embed]
      });
    } catch (error) {
      console.error('Error sending receipt:', error);
    }
  }

  /**
   * Update prize pool display
   */
  async updatePrizePoolDisplay(guild) {
    console.log('🎯 [WALLET] Starting pot totals display update...');

    const potTotalsChannelId = config.getChannel('POT_TOTALS_CHANNEL_ID');
    console.log(`🎯 [WALLET] POT_TOTALS_CHANNEL_ID: ${potTotalsChannelId}`);

    if (!potTotalsChannelId) {
      console.error('❌ [WALLET] No POT_TOTALS_CHANNEL_ID configured');
      return;
    }

    const channel = guild.channels.cache.get(potTotalsChannelId);
    console.log(`🎯 [WALLET] Channel resolution: ${channel ? 'Found' : 'NOT FOUND'}`);

    if (!channel) {
      console.error(`❌ [WALLET] Could not find pot totals channel with ID: ${potTotalsChannelId}`);
      return;
    }

    console.log(`🎯 [WALLET] Channel name: ${channel.name}, type: ${channel.type}`);

    const recentContributions = this.getRecentContributions(5);
    const topContributors = this.getContributionsByUser().slice(0, 5);

    const embed = {
      title: '💰 Prize Pool',
      description: `**Total: $${this.prizePool.total}**`,
      color: 0xffd700,
      fields: [],
      timestamp: new Date().toISOString()
    };

    if (recentContributions.length > 0) {
      embed.fields.push({
        name: '🕐 Recent Contributions',
        value: recentContributions.map(c => 
          `<@${c.userId}> - $${c.amount} (${c.reason}) ${c.timeAgo}`
        ).join('\n'),
        inline: false
      });
    }

    if (topContributors.length > 0) {
      embed.fields.push({
        name: '🏆 Top Contributors',
        value: topContributors.map((c, i) => 
          `${i + 1}. <@${c.userId}> - $${c.total}`
        ).join('\n'),
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.footer = { text: '(TEST MODE)' };
    }

    console.log(`🎯 [WALLET] Prize pool data: Total: $${this.prizePool.total}, Contributions: ${recentContributions.length}, Top Contributors: ${topContributors.length}`);

    try {
      console.log('🎯 [WALLET] Fetching recent messages from pot totals channel...');
      // Find existing prize pool message or send new one
      const messages = await channel.messages.fetch({ limit: 10 });
      console.log(`🎯 [WALLET] Fetched ${messages.size} messages from channel`);

      const existingMessage = messages.find(m =>
        m.author.id === guild.client.user.id &&
        m.embeds.length > 0 &&
        m.embeds[0].title === '💰 Prize Pool'
      );

      console.log(`🎯 [WALLET] Existing prize pool message: ${existingMessage ? 'Found' : 'Not found'}`);

      if (existingMessage) {
        console.log('🎯 [WALLET] Updating existing prize pool message...');
        await existingMessage.edit({ embeds: [embed] });
        console.log('✅ [WALLET] Successfully updated existing prize pool message');
      } else {
        console.log('🎯 [WALLET] Sending new prize pool message...');
        const sentMessage = await channel.send({ embeds: [embed] });
        console.log('✅ [WALLET] Successfully sent new prize pool message');
        console.log(`🎯 [WALLET] Message ID: ${sentMessage.id}`);
      }
    } catch (error) {
      console.error('❌ [WALLET] Error updating prize pool display:', error);
      console.error('❌ [WALLET] Error details:', error.message);
      console.error('❌ [WALLET] Error stack:', error.stack);
    }
  }

  /**
   * Format time ago helper
   */
  formatTimeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  }

  /**
   * Generate wallet summary for user
   */
  generateWalletSummary(userId) {
    const spending = this.getUserSpending(userId);
    const contributions = this.getUserContributions(userId);

    return {
      teamCost: spending.teamCost,
      devShopSpending: spending.devShopSpending,
      totalSpending: spending.totalSpending,
      contributions: contributions,
      teamKey: spending.teamKey,
      purchases: spending.purchases
    };
  }
}

module.exports = new WalletService();