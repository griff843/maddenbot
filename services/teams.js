const { loadData, saveData } = require('./storage');
const { teams, tierConfig, teamUtils } = require('../data/teams');
const config = require('../config');
const teamListService = require('./teamListService');

class TeamService {
  constructor() {
    this.teams = loadData('teams') || {};
    this.users = loadData('users') || {};
  }

  /**
   * Reload data from storage (for when data changes externally)
   */
  reloadData() {
    this.teams = loadData('teams') || {};
    this.users = loadData('users') || {};
    console.log('🔄 Team service data reloaded from storage');
  }

  /**
   * Get team ownership data
   */
  getTeamOwnership() {
    return this.teams;
  }

  /**
   * Get user team data
   */
  getUserTeam(userId) {
    return this.users[userId]?.teamKey || null;
  }

  /**
   * Check if team is available
   */
  isTeamAvailable(teamKey) {
    return !this.teams[teamKey]?.ownerId;
  }

  /**
   * Get team tier
   */
  getTeamTier(teamKey) {
    return teamUtils.getTeamTier(teamKey);
  }

  /**
   * Get tier configuration
   */
  getTierConfig(tier) {
    return tierConfig[tier] || null;
  }

  /**
   * Claim team (straight purchase)
   */
  async claimTeam(userId, teamKey, guild) {
    const teamName = teamKey;
    const tier = this.getTeamTier(teamName);
    
    if (!tier) {
      return { success: false, error: 'Invalid team' };
    }

    const tierInfo = this.getTierConfig(tier);
    
    if (!this.isTeamAvailable(teamName)) {
      return { success: false, error: 'Team is already claimed', needsBidWar: true };
    }

    // Tier 1 teams are bid-only
    if (tierInfo.bidOnly) {
      return { success: false, error: 'Tier 1 teams require bidding', needsBid: true };
    }

    // Remove previous team if user has one
    const previousTeam = this.getUserTeam(userId);
    if (previousTeam) {
      await this.removeTeamRole(userId, previousTeam, guild);
      delete this.teams[previousTeam];
    }

    // Assign new team
    this.teams[teamName] = {
      ownerId: userId,
      claimedAt: Date.now(),
      price: tierInfo.startPrice,
      tier: tier
    };

    this.users[userId] = {
      teamKey: teamName,
      tier: tier,
      claimedAt: Date.now()
    };

    // Save data
    saveData('teams', this.teams);
    saveData('users', this.users);

    // Register with enhanced bidding system for challenge period
    const enhancedBidding = require('./enhanced-bidding');
    await enhancedBidding.initializeChallengeperiod(teamName, userId, tierInfo.startPrice, tier, guild);

    // Assign role
    await this.assignTeamRole(userId, teamName, guild);

    // Update team list display
    await this.refreshTeamList(guild);

    return {
      success: true,
      teamName: teamName,
      tier: tier,
      price: tierInfo.startPrice
    };
  }

  /**
   * Release team ownership
   */
  async releaseTeam(userId, guild) {
    const currentTeam = this.getUserTeam(userId);
    
    if (!currentTeam) {
      return { success: false, error: 'You do not own any team' };
    }

    try {
      // Remove team role
      await this.removeTeamRole(userId, currentTeam, guild);
      
      // Clear ownership data
      delete this.teams[currentTeam];
      delete this.users[userId];
      
      // Save data
      saveData('teams', this.teams);
      saveData('users', this.users);
      
      // Update team list display
      await this.refreshTeamList(guild);
      
      console.log(`🏈 Team released: ${currentTeam} by user ${userId}`);
      
      return {
        success: true,
        releasedTeam: currentTeam
      };
    } catch (error) {
      console.error('Error releasing team:', error);
      return { success: false, error: 'Failed to release team' };
    }
  }

  /**
   * Transfer team ownership (used after bid wins)
   */
  async transferTeam(fromUserId, toUserId, teamKey, price, guild) {
    const teamName = teamKey;
    const tier = this.getTeamTier(teamName);

    // Remove from previous owner
    if (fromUserId) {
      await this.removeTeamRole(fromUserId, teamName, guild);
      delete this.users[fromUserId];
    }

    // Remove new owner's previous team
    const previousTeam = this.getUserTeam(toUserId);
    if (previousTeam) {
      await this.removeTeamRole(toUserId, previousTeam, guild);
      delete this.teams[previousTeam];
    }

    // Assign to new owner
    this.teams[teamName] = {
      ownerId: toUserId,
      claimedAt: Date.now(),
      price: price,
      tier: tier,
      wonFromBid: true
    };

    this.users[toUserId] = {
      teamKey: teamName,
      tier: tier,
      claimedAt: Date.now()
    };

    // Save data
    saveData('teams', this.teams);
    saveData('users', this.users);

    // Assign role
    await this.assignTeamRole(toUserId, teamName, guild);

    // Update team list display
    await this.refreshTeamList(guild);

    return { success: true };
  }

  /**
   * Generate team role name
   */
  generateRoleName(teamName) {
    const abbr = teamUtils.getTeamAbbreviation(teamName);
    return `🏈 ${teamName} GM`;
  }

  /**
   * Assign team role to user
   */
  async assignTeamRole(userId, teamName, guild) {
    if (config.isTestMode()) {
      console.log(`[TEST] Would assign role "${this.generateRoleName(teamName)}" to user ${userId}`);
      return;
    }

    try {
      const roleName = this.generateRoleName(teamName);
      let role = guild.roles.cache.find(r => r.name === roleName);

      // Create role if it doesn't exist
      if (!role) {
        const color = teamUtils.getTeamColor(teamName);
        role = await guild.roles.create({
          name: roleName,
          color: color,
          reason: 'Team GM role creation',
          mentionable: true
        });
      }

      // Assign role to user
      const member = await guild.members.fetch(userId);
      await member.roles.add(role);

    } catch (error) {
      console.error('Error assigning team role:', error);
    }
  }

  /**
   * Remove team role from user
   */
  async removeTeamRole(userId, teamName, guild) {
    if (config.isTestMode()) {
      console.log(`[TEST] Would remove role "${this.generateRoleName(teamName)}" from user ${userId}`);
      return;
    }

    try {
      const roleName = this.generateRoleName(teamName);
      const role = guild.roles.cache.find(r => r.name === roleName);

      if (role) {
        const member = await guild.members.fetch(userId);
        await member.roles.remove(role);
      }
    } catch (error) {
      console.error('Error removing team role:', error);
    }
  }

  /**
   * Get all teams organized by tier with availability
   */
  getAllTeamsWithStatus() {
    const result = {};
    
    Object.keys(teams).forEach(tier => {
      result[tier] = {
        tierInfo: tierConfig[tier],
        teams: teams[tier].map(teamName => ({
          name: teamName,
          key: teamName,
          available: this.isTeamAvailable(teamName),
          owner: this.teams[teamName]?.ownerId || null,
          price: tierConfig[tier].startPrice,
          claimedAt: this.teams[teamName]?.claimedAt || null
        }))
      };
    });

    return result;
  }

  /**
   * Get team list for embed display
   */
  getTeamListForDisplay() {
    const teamData = this.getAllTeamsWithStatus();
    const display = {};

    Object.keys(teamData).forEach(tier => {
      display[tier] = {
        ...teamData[tier],
        available: teamData[tier].teams.filter(t => t.available),
        claimed: teamData[tier].teams.filter(t => !t.available)
      };
    });

    return display;
  }

  /**
   * Get user's spending/purchase history
   */
  getUserSpending(userId) {
    const user = this.users[userId];
    if (!user) return { teamPrice: 0, devShopPurchases: 0, total: 0 };

    const purchases = loadData('purchases') || [];
    const userPurchases = purchases.filter(p => p.userId === userId);
    const devShopTotal = userPurchases.reduce((sum, p) => sum + p.price, 0);
    const teamPrice = user.teamKey ? (this.teams[user.teamKey]?.price || 0) : 0;

    return {
      teamPrice: teamPrice,
      devShopPurchases: devShopTotal,
      total: teamPrice + devShopTotal,
      purchases: userPurchases
    };
  }

  /**
   * Refresh the team list display in the designated channel
   */
  async refreshTeamList(guild) {
    try {
      await teamListService.postTeamList(guild);
    } catch (error) {
      console.error('Error refreshing team list:', error);
    }
  }

  /**
   * Unassign team from user (admin only)
   */
  async unassignTeam(userId, guild) {
    try {
      const userTeam = this.getUserTeam(userId);
      if (!userTeam) {
        return false; // User has no team
      }

      // Remove team role
      await this.removeTeamRole(userId, userTeam, guild);

      // Clear team ownership
      delete this.teams[userTeam];
      delete this.users[userId];

      // Save data with logging
      saveData('teams', this.teams);
      saveData('users', this.users);
      console.log(`🏈 Team unassigned: ${userTeam} from user ${userId} - Data saved to storage`);

      // Update team list display
      await this.refreshTeamList(guild);

      return true;
    } catch (error) {
      console.error('Error unassigning team:', error);
      return false;
    }
  }
}

module.exports = new TeamService();