const fs = require('fs');
const path = require('path');

class StrikeService {
    constructor() {
        this.strikesFile = path.join(__dirname, '..', 'storage', 'strikes.json');
        this.auditFile = path.join(__dirname, '..', 'storage', 'strike-audit.json');
        this.ensureFiles();
    }

    ensureFiles() {
        if (!fs.existsSync(this.strikesFile)) {
            fs.writeFileSync(this.strikesFile, JSON.stringify({}));
        }
        if (!fs.existsSync(this.auditFile)) {
            fs.writeFileSync(this.auditFile, JSON.stringify([]));
        }
    }

    loadStrikes() {
        try {
            return JSON.parse(fs.readFileSync(this.strikesFile, 'utf8'));
        } catch (error) {
            console.error('Error loading strikes:', error);
            return {};
        }
    }

    saveStrikes(strikes) {
        try {
            fs.writeFileSync(this.strikesFile, JSON.stringify(strikes, null, 2));
            return true;
        } catch (error) {
            console.error('Error saving strikes:', error);
            return false;
        }
    }

    loadAudit() {
        try {
            return JSON.parse(fs.readFileSync(this.auditFile, 'utf8'));
        } catch (error) {
            console.error('Error loading strike audit:', error);
            return [];
        }
    }

    saveAudit(audit) {
        try {
            fs.writeFileSync(this.auditFile, JSON.stringify(audit, null, 2));
            return true;
        } catch (error) {
            console.error('Error saving strike audit:', error);
            return false;
        }
    }

    generateStrikeId() {
        return Math.random().toString(36).substr(2, 9).toUpperCase();
    }

    /**
     * Add a strike to a user
     * @param {string} userId - Discord user ID
     * @param {string} reason - Reason for the strike
     * @param {string} issuerId - Discord user ID who issued the strike
     * @param {boolean} isAutomatic - Whether this was an automatic strike
     * @returns {Object} - Result with strike info and total count
     */
    async addStrike(userId, reason, issuerId, isAutomatic = false) {
        const strikes = this.loadStrikes();
        
        if (!strikes[userId]) {
            strikes[userId] = [];
        }

        const strike = {
            id: this.generateStrikeId(),
            reason: reason,
            issuerId: issuerId,
            timestamp: new Date().toISOString(),
            automatic: isAutomatic
        };

        strikes[userId].push(strike);
        this.saveStrikes(strikes);

        // Log to audit
        this.logAuditEvent('STRIKE_ADDED', userId, {
            strikeId: strike.id,
            reason: reason,
            issuerId: issuerId,
            automatic: isAutomatic,
            totalStrikes: strikes[userId].length
        });

        return {
            strike: strike,
            totalStrikes: strikes[userId].length,
            shouldRemove: strikes[userId].length >= 3
        };
    }

    /**
     * Add automatic strike for rule violations
     * @param {string} userId - Discord user ID
     * @param {string} violation - Type of violation
     * @param {Object} context - Additional context
     * @returns {Object} - Strike result
     */
    async addAutomaticStrike(userId, violation, context = {}) {
        let reason;
        
        switch (violation) {
            case 'CONCEDE_WITHOUT_APPROVAL':
                reason = `Conceded game without commissioner approval${context.gameId ? ` (Game: ${context.gameId})` : ''}`;
                break;
            case 'MISSED_GAME_DEADLINE':
                reason = `Failed to play game by scheduled deadline${context.week ? ` (Week ${context.week})` : ''}`;
                break;
            case 'INVALID_ROSTER_MOVE':
                reason = `Made invalid roster move${context.details ? `: ${context.details}` : ''}`;
                break;
            case 'UNSPORTSMANLIKE_CONDUCT':
                reason = `Unsportsmanlike conduct${context.details ? `: ${context.details}` : ''}`;
                break;
            default:
                reason = `Automatic penalty: ${violation}`;
        }

        return await this.addStrike(userId, reason, 'SYSTEM', true);
    }

    /**
     * Get all strikes for a user
     * @param {string} userId - Discord user ID
     * @returns {Array} - Array of strike objects
     */
    async getUserStrikes(userId) {
        const strikes = this.loadStrikes();
        return strikes[userId] || [];
    }

    /**
     * Get all strikes for all users
     * @returns {Object} - Object with userId as keys and strike arrays as values
     */
    async getAllStrikes() {
        return this.loadStrikes();
    }

    /**
     * Clear strikes for a user
     * @param {string} userId - Discord user ID
     * @param {number} count - Number of strikes to clear (null for all)
     * @param {string} clearedById - Who cleared the strikes
     * @returns {Object} - Result with cleared count and remaining strikes
     */
    async clearStrikes(userId, count = null, clearedById) {
        const strikes = this.loadStrikes();
        const userStrikes = strikes[userId] || [];
        
        if (userStrikes.length === 0) {
            return {
                clearedCount: 0,
                remainingStrikes: 0
            };
        }

        const originalCount = userStrikes.length;
        let clearedCount;

        if (count === null) {
            // Clear all strikes
            strikes[userId] = [];
            clearedCount = originalCount;
        } else {
            // Clear specific number of strikes (most recent first)
            const toClear = Math.min(count, userStrikes.length);
            strikes[userId] = userStrikes.slice(0, -toClear);
            clearedCount = toClear;
        }

        this.saveStrikes(strikes);

        // Log to audit
        this.logAuditEvent('STRIKES_CLEARED', userId, {
            clearedCount: clearedCount,
            remainingStrikes: strikes[userId].length,
            clearedById: clearedById
        });

        return {
            clearedCount: clearedCount,
            remainingStrikes: strikes[userId].length
        };
    }

    /**
     * Check if a user should be removed (3+ strikes)
     * @param {string} userId - Discord user ID
     * @returns {boolean} - True if user should be removed
     */
    async shouldUserBeRemoved(userId) {
        const userStrikes = await this.getUserStrikes(userId);
        return userStrikes.length >= 3;
    }

    /**
     * Get strike statistics
     * @returns {Object} - Statistics about strikes
     */
    async getStrikeStats() {
        const strikes = this.loadStrikes();
        const stats = {
            totalUsers: Object.keys(strikes).length,
            totalStrikes: 0,
            usersWithStrikes: 0,
            usersAtRisk: 0, // 2 strikes
            usersForRemoval: 0, // 3+ strikes
            automaticStrikes: 0,
            manualStrikes: 0
        };

        for (const [userId, userStrikes] of Object.entries(strikes)) {
            if (userStrikes.length > 0) {
                stats.usersWithStrikes++;
                stats.totalStrikes += userStrikes.length;
                
                if (userStrikes.length >= 3) {
                    stats.usersForRemoval++;
                } else if (userStrikes.length === 2) {
                    stats.usersAtRisk++;
                }

                // Count automatic vs manual strikes
                userStrikes.forEach(strike => {
                    if (strike.automatic) {
                        stats.automaticStrikes++;
                    } else {
                        stats.manualStrikes++;
                    }
                });
            }
        }

        return stats;
    }

    /**
     * Log audit event
     * @param {string} action - Action type
     * @param {string} userId - Target user ID
     * @param {Object} details - Event details
     */
    logAuditEvent(action, userId, details) {
        const audit = this.loadAudit();
        
        const event = {
            id: this.generateStrikeId(),
            action: action,
            userId: userId,
            timestamp: new Date().toISOString(),
            details: details
        };

        audit.push(event);
        
        // Keep only last 1000 audit events
        if (audit.length > 1000) {
            audit.splice(0, audit.length - 1000);
        }
        
        this.saveAudit(audit);
    }

    /**
     * Get recent audit events
     * @param {number} limit - Number of events to return
     * @returns {Array} - Array of audit events
     */
    async getAuditEvents(limit = 50) {
        const audit = this.loadAudit();
        return audit.slice(-limit).reverse(); // Most recent first
    }
}

module.exports = new StrikeService();