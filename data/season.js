/**
 * Season Management Module
 * Handles season lifecycle, trade deadlines, and resets
 */

const { dataStore, getUserData, getTeamData } = require('./store');
const persistence = require('./persistence');

class SeasonManager {
    constructor() {
        this.currentSeason = {
            name: 'Season 1',
            startDate: new Date().toISOString(),
            week: 1,
            tradeDeadlineWeek: 10,
            isTradeDeadlinePassed: false,
            champions: null,
            stats: {
                totalTrades: 0,
                totalUpgrades: 0,
                totalSpent: 0,
                mostValuableTeam: null
            }
        };
    }

    /**
     * Initialize season data
     */
    initialize(seasonData = null) {
        if (seasonData) {
            this.currentSeason = seasonData;
        }
        
        // Check if trade deadline has passed
        this.checkTradeDeadline();
    }

    /**
     * Get current season info
     */
    getCurrentSeason() {
        return this.currentSeason;
    }

    /**
     * Set current week
     */
    setWeek(weekNumber) {
        this.currentSeason.week = weekNumber;
        this.checkTradeDeadline();
        return this.currentSeason;
    }

    /**
     * Check if trade deadline has passed
     */
    checkTradeDeadline() {
        this.currentSeason.isTradeDeadlinePassed = 
            this.currentSeason.week > this.currentSeason.tradeDeadlineWeek;
        return this.currentSeason.isTradeDeadlinePassed;
    }

    /**
     * Can make trades (checks deadline)
     */
    canTrade() {
        return !this.currentSeason.isTradeDeadlinePassed;
    }

    /**
     * Set trade deadline week
     */
    setTradeDeadline(week) {
        this.currentSeason.tradeDeadlineWeek = week;
        this.checkTradeDeadline();
    }

    /**
     * Record champion
     */
    setChampion(teamName, userId) {
        this.currentSeason.champions = {
            team: teamName,
            owner: userId,
            date: new Date().toISOString()
        };
    }

    /**
     * Calculate season statistics
     */
    calculateSeasonStats() {
        const stats = {
            totalTrades: dataStore.trades.length,
            totalUpgrades: 0,
            totalSpent: 0,
            topSpenders: [],
            mostUpgradedTeams: [],
            teamRecords: {}
        };

        // Calculate user stats
        Object.entries(dataStore.users).forEach(([userId, userData]) => {
            if (userData.spent > 0) {
                stats.totalSpent += userData.spent;
                
                const totalUpgrades = Object.values(userData.upgradesUsed)
                    .reduce((sum, count) => sum + count, 0);
                
                stats.totalUpgrades += totalUpgrades;
                
                stats.topSpenders.push({
                    userId,
                    team: userData.team,
                    spent: userData.spent,
                    upgrades: totalUpgrades
                });
            }
        });

        // Sort top spenders
        stats.topSpenders.sort((a, b) => b.spent - a.spent);
        stats.topSpenders = stats.topSpenders.slice(0, 10);

        // Find most valuable team
        if (stats.topSpenders.length > 0) {
            stats.mostValuableTeam = stats.topSpenders[0];
        }

        this.currentSeason.stats = stats;
        return stats;
    }

    /**
     * Archive current season and reset for new season
     */
    async resetSeason(newSeasonName) {
        // Calculate final stats
        this.calculateSeasonStats();

        // Archive current season data
        const archiveData = {
            season: this.currentSeason,
            finalData: JSON.parse(JSON.stringify(dataStore)),
            archivedAt: new Date().toISOString()
        };

        // Save archive
        await persistence.archiveSeason(this.currentSeason.name);

        // Create hall of fame entry
        const hallOfFameEntry = this.createHallOfFameEntry();

        // Reset all data
        this.resetAllData();

        // Initialize new season
        this.currentSeason = {
            name: newSeasonName,
            startDate: new Date().toISOString(),
            week: 1,
            tradeDeadlineWeek: 10,
            isTradeDeadlinePassed: false,
            champions: null,
            stats: {
                totalTrades: 0,
                totalUpgrades: 0,
                totalSpent: 0,
                mostValuableTeam: null
            }
        };

        // Save the reset
        await persistence.forceSave();

        return {
            success: true,
            hallOfFameEntry,
            newSeason: this.currentSeason
        };
    }

    /**
     * Reset all data stores
     */
    resetAllData() {
        // Clear users but keep Discord IDs for continuity
        Object.keys(dataStore.users).forEach(userId => {
            dataStore.users[userId] = {
                team: null,
                tier: null,
                previousTeams: [],
                spent: 0,
                upgrades: {
                    xfactor: [],
                    superstar: [],
                    speed: [],
                    awareness: [],
                    physical: []
                },
                upgradesUsed: {
                    xfactor: 0,
                    superstar: 0,
                    speed: 0,
                    awareness: 0,
                    physical: 0
                },
                packagePurchased: false,
                joinedAt: dataStore.users[userId].joinedAt,
                lastActivity: new Date().toISOString()
            };
        });

        // Reset teams
        Object.keys(dataStore.teams).forEach(teamName => {
            dataStore.teams[teamName] = {
                claimed: false,
                owner: null,
                tier: null,
                claimedAt: null,
                previousOwners: [],
                bidHistory: [],
                totalInvested: 0
            };
        });

        // Clear other data
        dataStore.bids = {};
        dataStore.strikes = {};
        dataStore.trades = [];
        dataStore.prizePool = {
            total: 0,
            contributors: [],
            weeklyContributions: {},
            dailyContributions: {}
        };
        dataStore.upgradeHistory = {};
        dataStore.suspiciousActivity = {};
        dataStore.teamTransfers = [];
        dataStore.sessionData = {
            startTime: new Date(),
            lastReset: new Date(),
            upgradeCount: 0,
            transactionCount: 0
        };
    }

    /**
     * Create hall of fame entry
     */
    createHallOfFameEntry() {
        if (!this.currentSeason.champions) {
            return null;
        }

        return {
            season: this.currentSeason.name,
            champion: this.currentSeason.champions,
            stats: this.currentSeason.stats,
            date: new Date().toISOString()
        };
    }

    /**
     * Get season summary
     */
    getSeasonSummary() {
        this.calculateSeasonStats();

        return {
            name: this.currentSeason.name,
            week: this.currentSeason.week,
            started: this.currentSeason.startDate,
            tradeDeadline: `Week ${this.currentSeason.tradeDeadlineWeek}`,
            tradeDeadlinePassed: this.currentSeason.isTradeDeadlinePassed,
            champion: this.currentSeason.champions,
            stats: this.currentSeason.stats,
            daysActive: Math.floor(
                (new Date() - new Date(this.currentSeason.startDate)) / (1000 * 60 * 60 * 24)
            )
        };
    }

    /**
     * Advance to next week
     */
    advanceWeek() {
        this.currentSeason.week++;
        this.checkTradeDeadline();
        
        // Auto-save after advancing
        persistence.forceSave();
        
        return {
            newWeek: this.currentSeason.week,
            tradeDeadlinePassed: this.currentSeason.isTradeDeadlinePassed
        };
    }

    /**
     * Get weeks until trade deadline
     */
    getWeeksUntilDeadline() {
        if (this.currentSeason.isTradeDeadlinePassed) {
            return 0;
        }
        
        return this.currentSeason.tradeDeadlineWeek - this.currentSeason.week;
    }
}

// Singleton instance
const seasonManager = new SeasonManager();

module.exports = seasonManager;