/**
 * Bid Timer Manager
 * 
 * Manages all timing operations for the enhanced bidding system:
 * - Challenge period timers (24-hour windows)
 * - Bidding round timers (4-hour structured rounds)  
 * - Anti-sniping extensions (15-minute extensions)
 * - Quiet period enforcement
 * - Warning notifications scheduling
 */

const { loadData, saveData } = require('./storage');

class BidTimerManager {
  constructor() {
    this.activeTimers = new Map();
    this.scheduledTasks = new Map();
    this.warningTimers = new Map();
    
    // Recovery: Load any persisted timer data on startup
    this.loadPersistedTimers();
  }

  /**
   * Schedule challenge period end timer
   * @param {string} teamKey - Team identifier
   * @param {number} endTime - Timestamp when challenge period ends
   * @param {function} callback - Function to call when period ends
   */
  async scheduleChallengeEnd(teamKey, endTime, callback) {
    const timerId = `challenge_${teamKey}`;
    const timeUntilEnd = endTime - Date.now();
    
    if (timeUntilEnd <= 0) {
      // Already expired, execute immediately
      await callback();
      return;
    }

    // Clear any existing timer
    this.cancelTimer(timerId);

    // Schedule the timer
    const timer = setTimeout(async () => {
      console.log(`⏰ Challenge period ended for ${teamKey}`);
      try {
        await callback();
      } catch (error) {
        console.error(`Error executing challenge end callback for ${teamKey}:`, error);
      }
      
      // Clean up
      this.activeTimers.delete(timerId);
      this.removePersistentTimer(timerId);
    }, timeUntilEnd);

    // Store timer reference
    this.activeTimers.set(timerId, timer);
    
    // Persist timer data for recovery
    this.persistTimer(timerId, {
      type: 'challenge_end',
      teamKey: teamKey,
      endTime: endTime,
      timeUntilEnd: timeUntilEnd
    });

    console.log(`⏰ Challenge period timer set for ${teamKey} - ${Math.round(timeUntilEnd / 60000)} minutes remaining`);
  }

  /**
   * Schedule bidding round end timer
   * @param {string} bidWarId - Bid war identifier
   * @param {number} endTime - Timestamp when round ends
   * @param {function} callback - Function to call when round ends
   */
  async scheduleRoundEnd(bidWarId, endTime, callback) {
    const timerId = `round_${bidWarId}`;
    const timeUntilEnd = endTime - Date.now();
    
    if (timeUntilEnd <= 0) {
      // Already expired, execute immediately
      await callback();
      return;
    }

    // Clear any existing timer
    this.cancelTimer(timerId);

    // Schedule the timer
    const timer = setTimeout(async () => {
      console.log(`⏰ Bidding round ended for ${bidWarId}`);
      try {
        await callback();
      } catch (error) {
        console.error(`Error executing round end callback for ${bidWarId}:`, error);
      }
      
      // Clean up
      this.activeTimers.delete(timerId);
      this.removePersistentTimer(timerId);
    }, timeUntilEnd);

    // Store timer reference
    this.activeTimers.set(timerId, timer);
    
    // Persist timer data for recovery
    this.persistTimer(timerId, {
      type: 'round_end',
      bidWarId: bidWarId,
      endTime: endTime,
      timeUntilEnd: timeUntilEnd
    });

    console.log(`⏰ Round timer set for ${bidWarId} - ${Math.round(timeUntilEnd / 60000)} minutes remaining`);

    // Schedule warning notifications
    this.scheduleWarningNotifications(bidWarId, endTime);
  }

  /**
   * Schedule warning notifications for round end
   * @param {string} bidWarId - Bid war identifier
   * @param {number} endTime - When round ends
   */
  scheduleWarningNotifications(bidWarId, endTime) {
    const now = Date.now();
    
    // 1 hour warning
    const hourWarningTime = endTime - (60 * 60 * 1000);
    if (hourWarningTime > now) {
      const hourTimerId = `warning_hour_${bidWarId}`;
      const hourTimer = setTimeout(() => {
        this.triggerWarningNotification(bidWarId, 'hour_warning');
        this.warningTimers.delete(hourTimerId);
      }, hourWarningTime - now);
      
      this.warningTimers.set(hourTimerId, hourTimer);
    }

    // 15 minute warning  
    const fifteenWarningTime = endTime - (15 * 60 * 1000);
    if (fifteenWarningTime > now) {
      const fifteenTimerId = `warning_fifteen_${bidWarId}`;
      const fifteenTimer = setTimeout(() => {
        this.triggerWarningNotification(bidWarId, 'final_warning');
        this.warningTimers.delete(fifteenTimerId);
      }, fifteenWarningTime - now);
      
      this.warningTimers.set(fifteenTimerId, fifteenTimer);
    }

    // 5 minute warning
    const fiveWarningTime = endTime - (5 * 60 * 1000);
    if (fiveWarningTime > now) {
      const fiveTimerId = `warning_five_${bidWarId}`;
      const fiveTimer = setTimeout(() => {
        this.triggerWarningNotification(bidWarId, 'urgent_warning');
        this.warningTimers.delete(fiveTimerId);
      }, fiveWarningTime - now);
      
      this.warningTimers.set(fiveTimerId, fiveTimer);
    }
  }

  /**
   * Trigger warning notification (to be called by notification service)
   */
  triggerWarningNotification(bidWarId, warningType) {
    console.log(`⚠️ Triggering ${warningType} for bid war ${bidWarId}`);
    
    // Emit event for notification service to handle
    process.nextTick(() => {
      const bidNotifications = require('./bid-notifications');
      bidNotifications.sendWarningNotification(bidWarId, warningType);
    });
  }

  /**
   * Cancel a specific timer
   * @param {string} timerId - Timer identifier
   */
  cancelTimer(timerId) {
    const timer = this.activeTimers.get(timerId);
    if (timer) {
      clearTimeout(timer);
      this.activeTimers.delete(timerId);
      this.removePersistentTimer(timerId);
      console.log(`❌ Cancelled timer: ${timerId}`);
    }

    // Also cancel related warning timers
    if (timerId.startsWith('round_')) {
      const bidWarId = timerId.replace('round_', '');
      this.cancelWarningTimers(bidWarId);
    }
  }

  /**
   * Cancel warning timers for a bid war
   * @param {string} bidWarId - Bid war identifier
   */
  cancelWarningTimers(bidWarId) {
    const warningTypes = ['hour', 'fifteen', 'five'];
    
    warningTypes.forEach(type => {
      const timerId = `warning_${type}_${bidWarId}`;
      const timer = this.warningTimers.get(timerId);
      if (timer) {
        clearTimeout(timer);
        this.warningTimers.delete(timerId);
        console.log(`❌ Cancelled warning timer: ${timerId}`);
      }
    });
  }

  /**
   * Cancel all timers (for shutdown)
   */
  cancelAllTimers() {
    console.log('🛑 Cancelling all active timers...');
    
    // Cancel main timers
    this.activeTimers.forEach((timer, timerId) => {
      clearTimeout(timer);
      console.log(`❌ Cancelled timer: ${timerId}`);
    });
    this.activeTimers.clear();

    // Cancel warning timers
    this.warningTimers.forEach((timer, timerId) => {
      clearTimeout(timer);
      console.log(`❌ Cancelled warning timer: ${timerId}`);
    });
    this.warningTimers.clear();

    // Clear persistent data
    saveData('timer-recovery', {});
  }

  /**
   * Get active timer information
   */
  getActiveTimers() {
    const timers = [];
    
    const persistedTimers = loadData('timer-recovery') || {};
    
    Object.entries(persistedTimers).forEach(([timerId, data]) => {
      const remaining = data.endTime - Date.now();
      timers.push({
        id: timerId,
        type: data.type,
        teamKey: data.teamKey || null,
        bidWarId: data.bidWarId || null,
        endTime: data.endTime,
        remaining: remaining,
        expired: remaining <= 0
      });
    });

    return timers;
  }

  /**
   * Check for expired timers (recovery mechanism)
   */
  async checkExpiredTimers() {
    const persistedTimers = loadData('timer-recovery') || {};
    const now = Date.now();
    const expired = [];

    Object.entries(persistedTimers).forEach(([timerId, data]) => {
      if (data.endTime <= now) {
        expired.push({ timerId, data });
      }
    });

    if (expired.length > 0) {
      console.log(`⚠️ Found ${expired.length} expired timers during recovery`);
      
      for (const { timerId, data } of expired) {
        console.log(`⏰ Processing expired timer: ${timerId}`);
        
        try {
          if (data.type === 'challenge_end') {
            // Handle expired challenge period
            const enhancedBidding = require('./enhanced-bidding');
            await enhancedBidding.transitionToOwned(data.teamKey);
          } else if (data.type === 'round_end') {
            // Handle expired round
            const enhancedBidding = require('./enhanced-bidding');
            await enhancedBidding.handleRoundEnd(data.bidWarId);
          }
        } catch (error) {
          console.error(`Error processing expired timer ${timerId}:`, error);
        }
        
        // Clean up
        this.removePersistentTimer(timerId);
      }
    }
  }

  /**
   * Persist timer data for recovery
   * @param {string} timerId - Timer identifier
   * @param {object} data - Timer data
   */
  persistTimer(timerId, data) {
    const persistedTimers = loadData('timer-recovery') || {};
    persistedTimers[timerId] = {
      ...data,
      persistedAt: Date.now()
    };
    saveData('timer-recovery', persistedTimers);
  }

  /**
   * Remove timer from persistent storage
   * @param {string} timerId - Timer identifier
   */
  removePersistentTimer(timerId) {
    const persistedTimers = loadData('timer-recovery') || {};
    delete persistedTimers[timerId];
    saveData('timer-recovery', persistedTimers);
  }

  /**
   * Load persisted timers on startup
   */
  async loadPersistedTimers() {
    console.log('🔄 Loading persisted timers for recovery...');
    
    try {
      await this.checkExpiredTimers();
      
      const persistedTimers = loadData('timer-recovery') || {};
      const now = Date.now();
      let recoveredCount = 0;

      for (const [timerId, data] of Object.entries(persistedTimers)) {
        const remaining = data.endTime - now;
        
        if (remaining > 0) {
          // Timer still valid, recreate it
          if (data.type === 'challenge_end') {
            const enhancedBidding = require('./enhanced-bidding');
            await this.scheduleChallengeEnd(data.teamKey, data.endTime, async () => {
              await enhancedBidding.transitionToOwned(data.teamKey);
            });
          } else if (data.type === 'round_end') {
            const enhancedBidding = require('./enhanced-bidding');
            await this.scheduleRoundEnd(data.bidWarId, data.endTime, async () => {
              await enhancedBidding.handleRoundEnd(data.bidWarId);
            });
          }
          
          recoveredCount++;
          console.log(`✅ Recovered timer: ${timerId} (${Math.round(remaining / 60000)}m remaining)`);
        }
      }

      if (recoveredCount > 0) {
        console.log(`✅ Recovered ${recoveredCount} active timers`);
      } else {
        console.log('ℹ️ No active timers to recover');
      }

    } catch (error) {
      console.error('❌ Error loading persisted timers:', error);
    }
  }

  /**
   * Format time remaining for display
   * @param {number} endTime - End timestamp
   * @returns {string} Formatted time string
   */
  formatTimeRemaining(endTime) {
    const remaining = endTime - Date.now();
    if (remaining <= 0) return 'EXPIRED';
    
    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * Check if current time falls within quiet periods
   * @param {object} quietPeriods - Array of quiet period configurations
   * @returns {boolean} True if in quiet period
   */
  isInQuietPeriod(quietPeriods) {
    if (!quietPeriods || quietPeriods.length === 0) {
      return false;
    }

    const now = new Date();
    
    for (const period of quietPeriods) {
      if (!period.enabled) continue;
      
      const [startHour, startMin] = period.start.split(':').map(Number);
      const [endHour, endMin] = period.end.split(':').map(Number);
      
      const currentTime = now.getHours() * 60 + now.getMinutes();
      const startTime = startHour * 60 + startMin;
      const endTime = endHour * 60 + endMin;
      
      // Handle overnight periods
      if (startTime > endTime) {
        if (currentTime >= startTime || currentTime <= endTime) {
          return true;
        }
      } else {
        if (currentTime >= startTime && currentTime <= endTime) {
          return true;
        }
      }
    }
    
    return false;
  }

  /**
   * Calculate next available bid time (after quiet period)
   * @param {object} quietPeriods - Array of quiet period configurations
   * @returns {number|null} Timestamp when bidding resumes, or null if no quiet period
   */
  getNextAvailableBidTime(quietPeriods) {
    if (!this.isInQuietPeriod(quietPeriods)) {
      return null; // Not in quiet period
    }

    const now = new Date();
    
    for (const period of quietPeriods) {
      if (!period.enabled) continue;
      
      const [startHour, startMin] = period.start.split(':').map(Number);
      const [endHour, endMin] = period.end.split(':').map(Number);
      
      const currentTime = now.getHours() * 60 + now.getMinutes();
      const startTime = startHour * 60 + startMin;
      const endTime = endHour * 60 + endMin;
      
      // Calculate end of current quiet period
      let endDate = new Date(now);
      
      if (startTime > endTime) {
        // Overnight period
        if (currentTime >= startTime) {
          // Currently after start time, ends tomorrow
          endDate.setDate(endDate.getDate() + 1);
        }
        endDate.setHours(endHour, endMin, 0, 0);
      } else {
        // Same day period
        endDate.setHours(endHour, endMin, 0, 0);
      }
      
      return endDate.getTime();
    }
    
    return null;
  }

  /**
   * Get timer statistics
   */
  getTimerStats() {
    return {
      activeTimers: this.activeTimers.size,
      warningTimers: this.warningTimers.size,
      persistedTimers: Object.keys(loadData('timer-recovery') || {}).length,
      uptime: process.uptime()
    };
  }
}

module.exports = new BidTimerManager();