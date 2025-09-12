const StrikeService = require('./strike-service');
const { loadData, saveData } = require('./storage');
const config = require('../config');

class AutoStrikeManager {
    constructor() {
        this.activeMonitoring = new Set();
        this.gameApprovals = new Map(); // Track concede approvals
    }

    /**
     * Initialize auto-strike monitoring for game concede detection
     */
    async initialize() {
        console.log('🤖 Auto-Strike Manager initialized');
        
        // Load existing game approvals
        const approvals = loadData('concede-approvals') || {};
        this.gameApprovals = new Map(Object.entries(approvals));
    }

    /**
     * Check if a user has approval to concede a specific game
     * @param {string} userId - Discord user ID
     * @param {string} gameId - Game identifier
     * @returns {boolean} - True if approved to concede
     */
    hasConcedeApproval(userId, gameId) {
        const approvalKey = `${userId}-${gameId}`;
        return this.gameApprovals.has(approvalKey);
    }

    /**
     * Grant concede approval for a specific game
     * @param {string} userId - Discord user ID
     * @param {string} gameId - Game identifier
     * @param {string} approvedBy - Commissioner who approved
     */
    grantConcedeApproval(userId, gameId, approvedBy) {
        const approvalKey = `${userId}-${gameId}`;
        const approval = {
            userId,
            gameId,
            approvedBy,
            timestamp: new Date().toISOString()
        };

        this.gameApprovals.set(approvalKey, approval);
        this.saveApprovals();

        console.log(`✅ Concede approval granted for ${userId} on game ${gameId}`);
    }

    /**
     * Revoke concede approval
     * @param {string} userId - Discord user ID
     * @param {string} gameId - Game identifier
     */
    revokeConcedeApproval(userId, gameId) {
        const approvalKey = `${userId}-${gameId}`;
        this.gameApprovals.delete(approvalKey);
        this.saveApprovals();

        console.log(`❌ Concede approval revoked for ${userId} on game ${gameId}`);
    }

    /**
     * Handle detected concede without approval - auto-issue 2 strikes
     * @param {string} userId - Discord user ID
     * @param {string} gameId - Game identifier
     * @param {Object} gameContext - Additional game context
     * @returns {Object} - Strike result
     */
    async handleUnauthorizedConcede(userId, gameId, gameContext = {}) {
        console.log(`🚨 Unauthorized concede detected: User ${userId}, Game ${gameId}`);

        // Issue 2 automatic strikes for conceding without approval
        const strike1 = await StrikeService.addAutomaticStrike(
            userId, 
            'CONCEDE_WITHOUT_APPROVAL', 
            { 
                gameId,
                week: gameContext.week,
                opponent: gameContext.opponent,
                details: 'First strike for unauthorized concede'
            }
        );

        const strike2 = await StrikeService.addAutomaticStrike(
            userId, 
            'CONCEDE_WITHOUT_APPROVAL', 
            { 
                gameId,
                week: gameContext.week,
                opponent: gameContext.opponent,
                details: 'Second strike for unauthorized concede'
            }
        );

        // Check if user should be removed (3+ strikes)
        const shouldRemove = await StrikeService.shouldUserBeRemoved(userId);

        return {
            strikes: [strike1.strike, strike2.strike],
            totalStrikes: strike2.totalStrikes,
            shouldRemove: shouldRemove,
            gameId: gameId
        };
    }

    /**
     * Monitor a game for potential rule violations
     * @param {string} gameId - Game identifier
     * @param {Object} gameData - Game data to monitor
     */
    startGameMonitoring(gameId, gameData) {
        if (this.activeMonitoring.has(gameId)) {
            return; // Already monitoring
        }

        this.activeMonitoring.add(gameId);
        console.log(`👁️ Started monitoring game ${gameId} for violations`);

        // Game data should include: players, week, deadline, etc.
        // This would integrate with your existing game tracking system
    }

    /**
     * Stop monitoring a game
     * @param {string} gameId - Game identifier
     */
    stopGameMonitoring(gameId) {
        this.activeMonitoring.delete(gameId);
        console.log(`📴 Stopped monitoring game ${gameId}`);
    }

    /**
     * Check for missed game deadlines and issue strikes
     * @param {Array} missedGames - Array of missed game data
     */
    async handleMissedDeadlines(missedGames) {
        const results = [];

        for (const game of missedGames) {
            const { userId, gameId, week, opponent } = game;
            
            const strike = await StrikeService.addAutomaticStrike(
                userId,
                'MISSED_GAME_DEADLINE',
                { gameId, week, opponent }
            );

            results.push({
                userId,
                gameId,
                strike: strike.strike,
                totalStrikes: strike.totalStrikes,
                shouldRemove: strike.shouldRemove
            });
        }

        return results;
    }

    /**
     * Handle invalid roster moves
     * @param {string} userId - Discord user ID
     * @param {Object} moveDetails - Details of the invalid move
     */
    async handleInvalidRosterMove(userId, moveDetails) {
        const strike = await StrikeService.addAutomaticStrike(
            userId,
            'INVALID_ROSTER_MOVE',
            { details: moveDetails.reason, player: moveDetails.player }
        );

        return strike;
    }

    /**
     * Handle unsportsmanlike conduct
     * @param {string} userId - Discord user ID
     * @param {string} details - Details of the conduct
     * @param {string} reportedBy - Who reported it
     */
    async handleUnsportsmanlikeConduct(userId, details, reportedBy) {
        const strike = await StrikeService.addAutomaticStrike(
            userId,
            'UNSPORTSMANLIKE_CONDUCT',
            { details, reportedBy }
        );

        return strike;
    }

    /**
     * Get all pending removals (users with 3+ strikes)
     * @returns {Array} - Users that should be removed
     */
    async getPendingRemovals() {
        const allStrikes = await StrikeService.getAllStrikes();
        const pendingRemovals = [];

        for (const [userId, strikes] of Object.entries(allStrikes)) {
            if (strikes.length >= 3) {
                const recentStrikes = strikes.slice(-3); // Last 3 strikes
                pendingRemovals.push({
                    userId,
                    totalStrikes: strikes.length,
                    recentStrikes: recentStrikes,
                    lastStrikeDate: recentStrikes[recentStrikes.length - 1].timestamp
                });
            }
        }

        return pendingRemovals.sort((a, b) => 
            new Date(b.lastStrikeDate) - new Date(a.lastStrikeDate)
        );
    }

    /**
     * Save approvals to storage
     */
    saveApprovals() {
        const approvalsObj = Object.fromEntries(this.gameApprovals);
        saveData('concede-approvals', approvalsObj);
    }

    /**
     * Get strike statistics for dashboard
     * @returns {Object} - Statistics
     */
    async getSystemStats() {
        const stats = await StrikeService.getStrikeStats();
        const pendingRemovals = await this.getPendingRemovals();
        
        return {
            ...stats,
            pendingRemovals: pendingRemovals.length,
            activeGameMonitoring: this.activeMonitoring.size,
            activeApprovals: this.gameApprovals.size
        };
    }
}

module.exports = new AutoStrikeManager();