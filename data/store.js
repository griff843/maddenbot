/**
 * Enhanced Store Module
 * Central state management with improved data structures and validation
 */

// Central data store with enhanced structure
const dataStore = {
    // User data indexed by Discord user ID
    users: {},
    
    // Team ownership and status
    teams: {},
    
    // Active bid wars
    bids: {},
    
    // Strike system tracking
    strikes: {},
    
    // Trade submissions
    trades: [],
    
    // Prize pool tracking
    prizePool: {
        total: 0,
        contributors: [],
        weeklyContributions: {},
        dailyContributions: {}
    },
    
    // Detailed upgrade history
    upgradeHistory: {},
    
    // Suspicious activity tracking
    suspiciousActivity: {},
    
    // Team transfer history
    teamTransfers: [],
    
    // Session data
    sessionData: {
        startTime: new Date(),
        lastReset: new Date(),
        upgradeCount: 0,
        transactionCount: 0
    }
};

/**
 * User Data Management
 */
function getUserData(userId) {
    if (!dataStore.users[userId]) {
        dataStore.users[userId] = {
            // Team ownership
            team: null,
            tier: null,
            previousTeams: [],
            
            // Financial tracking
            spent: 0,
            
            // Upgrade tracking by type
            upgrades: {
                xfactor: [],
                superstar: [],
                speed: [],
                awareness: [],
                physical: []
            },
            
            // Upgrade usage counters
            upgradesUsed: {
                xfactor: 0,
                superstar: 0,
                speed: 0,
                awareness: 0,
                physical: 0
            },
            
            // Package tracking
            packagePurchased: false,
            
            // Timestamps
            joinedAt: new Date().toISOString(),
            lastActivity: new Date().toISOString()
        };
    }
    
    // Update last activity
    dataStore.users[userId].lastActivity = new Date().toISOString();
    
    return dataStore.users[userId];
}

/**
 * Team Data Management
 */
function getTeamData(teamName) {
    if (!dataStore.teams[teamName]) {
        dataStore.teams[teamName] = {
            claimed: false,
            owner: null,
            tier: null,
            claimedAt: null,
            previousOwners: [],
            bidHistory: [],
            totalInvested: 0
        };
    }
    return dataStore.teams[teamName];
}

/**
 * Set team ownership with history tracking
 */
function setTeamOwner(teamName, userId, tier) {
    const teamData = getTeamData(teamName);
    const userData = getUserData(userId);
    
    // Track previous owner
    if (teamData.owner && teamData.owner !== userId) {
        teamData.previousOwners.push({
            userId: teamData.owner,
            from: teamData.claimedAt,
            to: new Date().toISOString()
        });
        
        // Record transfer
        dataStore.teamTransfers.push({
            team: teamName,
            from: teamData.owner,
            to: userId,
            timestamp: new Date().toISOString(),
            reason: 'transfer'
        });
    }
    
    // Update team data
    teamData.claimed = true;
    teamData.owner = userId;
    teamData.tier = tier;
    teamData.claimedAt = new Date().toISOString();
    
    // Update user data
    if (userData.team && userData.team !== teamName) {
        userData.previousTeams.push({
            team: userData.team,
            tier: userData.tier,
            leftAt: new Date().toISOString()
        });
    }
    
    userData.team = teamName;
    userData.tier = tier;
}

/**
 * Release team ownership
 */
function releaseTeam(teamName) {
    const teamData = getTeamData(teamName);
    
    if (teamData.owner) {
        const userData = getUserData(teamData.owner);
        userData.team = null;
        userData.tier = null;
        
        teamData.previousOwners.push({
            userId: teamData.owner,
            from: teamData.claimedAt,
            to: new Date().toISOString()
        });
    }
    
    teamData.claimed = false;
    teamData.owner = null;
    teamData.claimedAt = null;
}

/**
 * Prize Pool Management
 */
function addToPrizePool(amount, userId, description) {
    dataStore.prizePool.total += amount;
    
    const contribution = {
        userId,
        amount,
        description,
        timestamp: new Date().toISOString()
    };
    
    dataStore.prizePool.contributors.push(contribution);
    
    // Track weekly contributions
    const week = getWeekNumber();
    if (!dataStore.prizePool.weeklyContributions[week]) {
        dataStore.prizePool.weeklyContributions[week] = 0;
    }
    dataStore.prizePool.weeklyContributions[week] += amount;
    
    // Track daily contributions
    const today = new Date().toDateString();
    if (!dataStore.prizePool.dailyContributions[today]) {
        dataStore.prizePool.dailyContributions[today] = 0;
    }
    dataStore.prizePool.dailyContributions[today] += amount;
    
    // Update session data
    dataStore.sessionData.transactionCount++;
}

/**
 * Upgrade History Management
 */
function recordUpgrade(userId, upgrade, player, price, team) {
    if (!dataStore.upgradeHistory[userId]) {
        dataStore.upgradeHistory[userId] = [];
    }
    
    const upgradeRecord = {
        upgrade,
        player,
        price,
        team,
        timestamp: new Date().toISOString(),
        week: getWeekNumber()
    };
    
    dataStore.upgradeHistory[userId].push(upgradeRecord);
    
    // Update session data
    dataStore.sessionData.upgradeCount++;
}

/**
 * Check if player is already upgraded
 */
function isPlayerUpgraded(userId, player) {
    if (!dataStore.upgradeHistory[userId]) return false;
    
    return dataStore.upgradeHistory[userId].some(h => 
        h.player.toLowerCase() === player.toLowerCase()
    );
}

/**
 * Check if player has specific stat upgrade
 */
function hasStatUpgrade(userId, statType, playerName) {
    const userData = getUserData(userId);
    
    // Check if this specific player already has this stat type
    if (!dataStore.upgradeHistory[userId]) return false;
    
    return dataStore.upgradeHistory[userId].some(h => 
        h.player.toLowerCase() === playerName.toLowerCase() && 
        h.upgrade === statType
    );
}

/**
 * Remove player upgrade (unlock)
 */
function removePlayerUpgrade(userId, player) {
    if (!dataStore.upgradeHistory[userId]) return false;
    
    const originalLength = dataStore.upgradeHistory[userId].length;
    dataStore.upgradeHistory[userId] = dataStore.upgradeHistory[userId].filter(
        h => h.player.toLowerCase() !== player.toLowerCase()
    );
    
    // Update user's upgrade counts if something was removed
    if (dataStore.upgradeHistory[userId].length < originalLength) {
        const userData = getUserData(userId);
        
        // Recalculate upgrade usage
        userData.upgradesUsed = {
            xfactor: 0,
            superstar: 0,
            speed: 0,
            awareness: 0,
            physical: 0
        };
        
        userData.upgrades = {
            xfactor: [],
            superstar: [],
            speed: [],
            awareness: [],
            physical: []
        };
        
        // Rebuild from history
        dataStore.upgradeHistory[userId].forEach(h => {
            userData.upgradesUsed[h.upgrade]++;
            userData.upgrades[h.upgrade].push(h.player);
        });
        
        return true;
    }
    
    return false;
}


/**
 * Suspicious Activity Detection
 */
function flagSuspiciousActivity(userId, currentTeam) {
    const userData = getUserData(userId);
    const history = dataStore.upgradeHistory[userId] || [];
    
    // Check for upgrades across multiple teams
    const teamsUsed = new Set();
    history.forEach(h => {
        if (h.team) teamsUsed.add(h.team);
    });
    
    // Flag if user has upgrades on 2+ different teams
    if (teamsUsed.size >= 2) {
        if (!dataStore.suspiciousActivity[userId]) {
            dataStore.suspiciousActivity[userId] = {
                flags: [],
                firstFlagged: new Date().toISOString(),
                lastFlagged: null
            };
        }
        
        dataStore.suspiciousActivity[userId].flags.push({
            type: 'MULTIPLE_TEAMS',
            details: `Upgrades across ${teamsUsed.size} teams: ${Array.from(teamsUsed).join(', ')}`,
            timestamp: new Date().toISOString()
        });
        
        dataStore.suspiciousActivity[userId].lastFlagged = new Date().toISOString();
        
        return true;
    }
    
    // Check for rapid upgrade purchases (10+ in one hour)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentUpgrades = history.filter(h => 
        new Date(h.timestamp) > oneHourAgo
    );
    
    if (recentUpgrades.length >= 10) {
        if (!dataStore.suspiciousActivity[userId]) {
            dataStore.suspiciousActivity[userId] = {
                flags: [],
                firstFlagged: new Date().toISOString(),
                lastFlagged: null
            };
        }
        
        dataStore.suspiciousActivity[userId].flags.push({
            type: 'RAPID_PURCHASES',
            details: `${recentUpgrades.length} upgrades in the last hour`,
            timestamp: new Date().toISOString()
        });
        
        dataStore.suspiciousActivity[userId].lastFlagged = new Date().toISOString();
        
        return true;
    }
    
    return false;
}

/**
 * Get upgrade analytics for a user
 */
function getUpgradeAnalytics(userId) {
    const history = dataStore.upgradeHistory[userId] || [];
    const userData = getUserData(userId);
    
    // Calculate totals
    let totalSpent = 0;
    const upgradesByType = {};
    const teamsUsed = new Set();
    const playersByType = {};
    
    history.forEach(h => {
        totalSpent += h.price;
        
        if (h.team) teamsUsed.add(h.team);
        
        if (!upgradesByType[h.upgrade]) {
            upgradesByType[h.upgrade] = 0;
            playersByType[h.upgrade] = [];
        }
        
        upgradesByType[h.upgrade]++;
        playersByType[h.upgrade].push(h.player);
    });
    
    return {
        totalSpent,
        totalUpgrades: history.length,
        upgradesByType,
        playersByType,
        teamsUsed: Array.from(teamsUsed),
        averagePrice: history.length > 0 ? Math.round(totalSpent / history.length) : 0,
        suspiciousActivity: dataStore.suspiciousActivity[userId] ? true : false
    };
}

/**
 * Strike System Management
 */
function addStrike(userId, reason, issuedBy) {
    if (!dataStore.strikes[userId]) {
        dataStore.strikes[userId] = {
            count: 0,
            history: []
        };
    }
    
    dataStore.strikes[userId].count++;
    dataStore.strikes[userId].history.push({
        reason,
        issuedBy,
        timestamp: new Date().toISOString(),
        strikeNumber: dataStore.strikes[userId].count
    });
    
    return dataStore.strikes[userId].count;
}

function getStrikes(userId) {
    return dataStore.strikes[userId] || { count: 0, history: [] };
}

function removeStrike(userId) {
    if (!dataStore.strikes[userId] || dataStore.strikes[userId].count === 0) {
        return false;
    }
    
    dataStore.strikes[userId].count--;
    dataStore.strikes[userId].history.push({
        reason: 'Strike removed',
        timestamp: new Date().toISOString(),
        strikeNumber: dataStore.strikes[userId].count
    });
    
    return true;
}

/**
 * Trade Management
 */
function submitTrade(tradeData) {
    const trade = {
        id: generateTradeId(),
        ...tradeData,
        status: 'pending',
        submittedAt: new Date().toISOString(),
        approvals: [],
        rejections: []
    };
    
    dataStore.trades.push(trade);
    return trade.id;
}

function getTrade(tradeId) {
    return dataStore.trades.find(t => t.id === tradeId);
}

function approveTrade(tradeId, userId) {
    const trade = getTrade(tradeId);
    if (!trade) return false;
    
    if (!trade.approvals.includes(userId)) {
        trade.approvals.push(userId);
    }
    
    // Check if trade is fully approved (3 commissioners)
    if (trade.approvals.length >= 3) {
        trade.status = 'approved';
        trade.approvedAt = new Date().toISOString();
    }
    
    return true;
}

function rejectTrade(tradeId, userId, reason) {
    const trade = getTrade(tradeId);
    if (!trade) return false;
    
    trade.rejections.push({ userId, reason, timestamp: new Date().toISOString() });
    trade.status = 'rejected';
    trade.rejectedAt = new Date().toISOString();
    
    return true;
}

/**
 * Bid Management
 */
function startBid(teamName, startingBid, startedBy) {
    const bidId = generateBidId();
    
    dataStore.bids[bidId] = {
        id: bidId,
        team: teamName,
        startingBid,
        currentBid: startingBid,
        currentBidder: null,
        bidHistory: [],
        startedBy,
        startedAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
        status: 'active'
    };
    
    return bidId;
}

function placeBid(bidId, userId, amount) {
    const bid = dataStore.bids[bidId];
    if (!bid || bid.status !== 'active') return false;
    
    if (amount <= bid.currentBid) return false;
    
    bid.bidHistory.push({
        userId: bid.currentBidder,
        amount: bid.currentBid,
        timestamp: new Date().toISOString()
    });
    
    bid.currentBid = amount;
    bid.currentBidder = userId;
    
    // Extend bid if within 5 minutes of ending
    const endsAt = new Date(bid.endsAt);
    const now = new Date();
    const fiveMinutes = 5 * 60 * 1000;
    
    if (endsAt - now < fiveMinutes) {
        bid.endsAt = new Date(now.getTime() + fiveMinutes).toISOString();
    }
    
    return true;
}

function endBid(bidId) {
    const bid = dataStore.bids[bidId];
    if (!bid) return null;
    
    bid.status = 'completed';
    bid.completedAt = new Date().toISOString();
    
    return {
        winner: bid.currentBidder,
        winningBid: bid.currentBid,
        team: bid.team
    };
}

/**
 * Data Export/Import for persistence
 */
function exportData() {
    return JSON.stringify(dataStore, null, 2);
}

function importData(jsonData) {
    try {
        const imported = JSON.parse(jsonData);
        Object.assign(dataStore, imported);
        return true;
    } catch (error) {
        console.error('Failed to import data:', error);
        return false;
    }
}

/**
 * Statistics and Reports
 */
function getGlobalStats() {
    const stats = {
        totalUsers: Object.keys(dataStore.users).length,
        activeUsers: 0,
        totalTeamsClaimed: 0,
        totalUpgrades: 0,
        totalRevenue: dataStore.prizePool.total,
        totalStrikes: 0,
        activeBids: 0,
        pendingTrades: 0
    };
    
    // Count active users (activity in last 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    Object.values(dataStore.users).forEach(user => {
        if (new Date(user.lastActivity) > sevenDaysAgo) {
            stats.activeUsers++;
        }
    });
    
    // Count claimed teams
    Object.values(dataStore.teams).forEach(team => {
        if (team.claimed) stats.totalTeamsClaimed++;
    });
    
    // Count total upgrades
    Object.values(dataStore.upgradeHistory).forEach(history => {
        stats.totalUpgrades += history.length;
    });
    
    // Count total strikes
    Object.values(dataStore.strikes).forEach(strike => {
        stats.totalStrikes += strike.count;
    });
    
    // Count active bids
    Object.values(dataStore.bids).forEach(bid => {
        if (bid.status === 'active') stats.activeBids++;
    });
    
    // Count pending trades
    dataStore.trades.forEach(trade => {
        if (trade.status === 'pending') stats.pendingTrades++;
    });
    
    return stats;
}

/**
 * Utility Functions
 */
function getWeekNumber() {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const diff = now - start;
    const oneWeek = 1000 * 60 * 60 * 24 * 7;
    return Math.floor(diff / oneWeek);
}

function generateBidId() {
    return `BID-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function generateTradeId() {
    return `TRADE-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Cleanup functions
 */
function cleanupOldData(daysToKeep = 90) {
    const cutoffDate = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);
    
    // Clean old bid history
    Object.keys(dataStore.bids).forEach(bidId => {
        const bid = dataStore.bids[bidId];
        if (bid.status === 'completed' && new Date(bid.completedAt) < cutoffDate) {
            delete dataStore.bids[bidId];
        }
    });
    
    // Clean old trades
    dataStore.trades = dataStore.trades.filter(trade => {
        if (trade.status === 'pending') return true;
        return new Date(trade.submittedAt) >= cutoffDate;
    });
    
    return true;
}

module.exports = { 
    dataStore,
    getUserData,
    getTeamData,
    setTeamOwner,
    releaseTeam,
    addToPrizePool,
    recordUpgrade,
    isPlayerUpgraded,
    hasStatUpgrade,
    removePlayerUpgrade,
    flagSuspiciousActivity,
    getUpgradeAnalytics,
    addStrike,
    getStrikes,
    removeStrike,
    submitTrade,
    getTrade,
    approveTrade,
    rejectTrade,
    startBid,
    placeBid,
    endBid,
    exportData,
    importData,
    getGlobalStats,
    cleanupOldData
};