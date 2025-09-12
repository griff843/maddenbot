const fs = require('fs').promises;
const path = require('path');

class WindowTrackingService {
    constructor() {
        this.windowOverridesPath = path.join(__dirname, '../../storage/sim-window-overrides.json');
        this.ensureOverridesFile();
    }

    async ensureOverridesFile() {
        try {
            await fs.access(this.windowOverridesPath);
        } catch {
            await fs.writeFile(this.windowOverridesPath, JSON.stringify({}), 'utf8');
        }
    }

    async setWindowOverride(threadId, startDateTime, endDateTime, setByUserId) {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            
            overrides[threadId] = {
                start: startDateTime,
                end: endDateTime,
                setBy: setByUserId,
                setAt: new Date().toISOString()
            };

            await fs.writeFile(this.windowOverridesPath, JSON.stringify(overrides, null, 2), 'utf8');
            return true;
        } catch (error) {
            console.error('Failed to set window override:', error);
            return false;
        }
    }

    async getWindowOverride(threadId) {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            return overrides[threadId] || null;
        } catch (error) {
            console.error('Failed to get window override:', error);
            return null;
        }
    }

    async removeWindowOverride(threadId) {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            delete overrides[threadId];
            await fs.writeFile(this.windowOverridesPath, JSON.stringify(overrides, null, 2), 'utf8');
            return true;
        } catch (error) {
            console.error('Failed to remove window override:', error);
            return false;
        }
    }

    async getAllOverrides() {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            return overrides;
        } catch (error) {
            console.error('Failed to get all overrides:', error);
            return {};
        }
    }

    parseDateTime(dateTimeString) {
        // Support multiple datetime formats
        const formats = [
            // ISO format: 2024-01-15T14:30:00Z
            /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2}))$/,
            // Date with time: 2024-01-15 14:30:00
            /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})$/,
            // Date with time (12-hour): 2024-01-15 2:30:00 PM
            /^(\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}:\d{2} (?:AM|PM))$/i,
            // Short format: 1/15/2024 2:30 PM
            /^(\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d{2} (?:AM|PM))$/i
        ];

        for (const format of formats) {
            if (format.test(dateTimeString)) {
                const date = new Date(dateTimeString);
                if (!isNaN(date.getTime())) {
                    return date;
                }
            }
        }

        return null;
    }

    validateWindowTimes(startDateTime, endDateTime) {
        const start = this.parseDateTime(startDateTime);
        const end = this.parseDateTime(endDateTime);

        if (!start) {
            return { valid: false, error: 'Invalid start date/time format' };
        }

        if (!end) {
            return { valid: false, error: 'Invalid end date/time format' };
        }

        if (start >= end) {
            return { valid: false, error: 'Start time must be before end time' };
        }

        const duration = end.getTime() - start.getTime();
        const maxDuration = 7 * 24 * 60 * 60 * 1000; // 7 days
        
        if (duration > maxDuration) {
            return { valid: false, error: 'Sim window cannot be longer than 7 days' };
        }

        return { valid: true, start, end };
    }

    /**
     * Set a window override with detailed options
     * @param {Object} options - Override options
     * @returns {Object} Result of the operation
     */
    async setWindowOverride(options) {
        try {
            const { windowType, week, startTime, endTime, setBy, reason } = options;
            
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            
            const overrideKey = `${windowType}_${week}`;
            overrides[overrideKey] = {
                windowType,
                week,
                startTime,
                endTime,
                setBy,
                reason,
                setAt: new Date().toISOString()
            };

            await fs.writeFile(this.windowOverridesPath, JSON.stringify(overrides, null, 2), 'utf8');
            return { success: true, overrideKey };
        } catch (error) {
            console.error('Failed to set window override:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Get simulation window for a thread or week
     * @param {string} threadName - Thread name to analyze for week info
     * @param {string} week - Optional specific week
     * @returns {Object} Sim window information
     */
    async getSimWindow(threadName = '', week = null) {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            
            // Try to find override by week or thread name
            let override = null;
            
            if (week) {
                // Look for specific week override
                const keys = ['regular', 'playoffs', 'championship'];
                for (const windowType of keys) {
                    const key = `${windowType}_${week}`;
                    if (overrides[key]) {
                        override = overrides[key];
                        break;
                    }
                }
            }

            if (override) {
                return {
                    startTime: override.startTime,
                    endTime: override.endTime,
                    isOverride: true,
                    windowType: override.windowType,
                    week: override.week,
                    setBy: override.setBy
                };
            }

            // Default sim window (48 hours from now)
            const now = Date.now();
            const defaultStart = now;
            const defaultEnd = now + (48 * 60 * 60 * 1000); // 48 hours

            return {
                startTime: defaultStart,
                endTime: defaultEnd,
                isOverride: false,
                windowType: 'default',
                week: null,
                setBy: null
            };

        } catch (error) {
            console.error('Failed to get sim window:', error);
            // Return default window on error
            const now = Date.now();
            return {
                startTime: now,
                endTime: now + (48 * 60 * 60 * 1000),
                isOverride: false,
                windowType: 'default',
                week: null,
                setBy: null,
                error: error.message
            };
        }
    }

    /**
     * Get all active window overrides
     * @returns {Array} Array of active overrides
     */
    async getActiveOverrides() {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            const now = Date.now();
            const active = [];

            for (const [key, override] of Object.entries(overrides)) {
                // Only include future or current overrides
                if (override.endTime > now) {
                    active.push({
                        key,
                        ...override
                    });
                }
            }

            // Sort by start time
            active.sort((a, b) => a.startTime - b.startTime);
            return active;

        } catch (error) {
            console.error('Failed to get active overrides:', error);
            return [];
        }
    }

    /**
     * Clean up expired window overrides
     * @param {number} daysOld - Remove overrides older than this many days (default: 30)
     * @returns {number} Number of overrides cleaned up
     */
    async cleanupExpiredOverrides(daysOld = 30) {
        try {
            const overrides = JSON.parse(await fs.readFile(this.windowOverridesPath, 'utf8'));
            const cutoffTime = Date.now() - (daysOld * 24 * 60 * 60 * 1000);
            
            let cleanedCount = 0;
            const cleanedOverrides = {};

            for (const [key, override] of Object.entries(overrides)) {
                if (override.endTime > cutoffTime) {
                    cleanedOverrides[key] = override;
                } else {
                    cleanedCount++;
                }
            }

            await fs.writeFile(this.windowOverridesPath, JSON.stringify(cleanedOverrides, null, 2), 'utf8');
            
            if (cleanedCount > 0) {
                console.log(`Cleaned up ${cleanedCount} expired sim window overrides`);
            }
            
            return cleanedCount;

        } catch (error) {
            console.error('Failed to cleanup expired overrides:', error);
            return 0;
        }
    }
}

// Export both new class and old compatibility instance
const windowTrackingService = new WindowTrackingService();
module.exports = { WindowTrackingService, ...windowTrackingService };