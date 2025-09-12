/**
 * Auction Timer Management
 * Handles timing, soft-close, and window management
 */

const { DateTime } = require('luxon');

class AuctionTimerManager {
  constructor() {
    this.timers = new Map();
    this.config = {
      windowTz: process.env.BID_WINDOW_TZ || 'America/New_York',
      windowStart: process.env.BID_WINDOW_START || '19:00',
      windowEnd: process.env.BID_WINDOW_END || '23:00',
      softCloseMinutes: parseInt(process.env.BID_SOFT_CLOSE_MINUTES) || 5,
      maxExtensionsPerNight: parseInt(process.env.BID_MAX_EXTENSIONS_PER_NIGHT) || 3,
    };
  }
  
  /**
   * Check if current time is within bidding window
   */
  isInBiddingWindow() {
    const now = DateTime.now().setZone(this.config.windowTz);
    const windowStart = DateTime.fromFormat(this.config.windowStart, 'HH:mm').setZone(this.config.windowTz);
    const windowEnd = DateTime.fromFormat(this.config.windowEnd, 'HH:mm').setZone(this.config.windowTz);
    
    const todayStart = windowStart.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });
    const todayEnd = windowEnd.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });

    return now >= todayStart && now <= todayEnd;
  }
  
  /**
   * Get time until bidding window opens
   */
  getTimeUntilWindow() {
    const now = DateTime.now().setZone(this.config.windowTz);
    const windowStart = DateTime.fromFormat(this.config.windowStart, 'HH:mm').setZone(this.config.windowTz);
    
    const nextWindow = windowStart.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });
    
    // If past today's window, get tomorrow's
    if (now > nextWindow) {
      nextWindow.plus({ days: 1 });
    }
    
    return {
      nextWindowAt: nextWindow.toISO(),
      timeUntil: nextWindow.diff(now),
      formatted: nextWindow.diff(now).toFormat("h'h' m'm'")
    };
  }
  
  /**
   * Get time until window ends
   */
  getTimeUntilWindowEnd() {
    const now = DateTime.now().setZone(this.config.windowTz);
    const windowEnd = DateTime.fromFormat(this.config.windowEnd, 'HH:mm').setZone(this.config.windowTz);
    
    const todayEnd = windowEnd.set({ 
      year: now.year, 
      month: now.month, 
      day: now.day 
    });

    return todayEnd.toMillis();
  }
  
  /**
   * Check if we're in soft-close period
   */
  isInSoftClose() {
    if (!this.isInBiddingWindow()) return false;
    
    const windowEnd = this.getTimeUntilWindowEnd();
    const timeUntilEnd = windowEnd - Date.now();
    const softCloseMs = this.config.softCloseMinutes * 60 * 1000;
    
    return timeUntilEnd <= softCloseMs && timeUntilEnd > 0;
  }
  
  /**
   * Handle soft-close extension logic
   */
  handleSoftClose(threadId, state) {
    const today = new Date().toDateString();
    
    // Initialize extensions counter
    if (!state.dailyExtensions) state.dailyExtensions = {};
    if (!state.dailyExtensions[today]) state.dailyExtensions[today] = 0;
    
    const extensionsUsed = state.dailyExtensions[today];
    const canExtend = extensionsUsed < this.config.maxExtensionsPerNight;
    
    if (this.isInSoftClose() && canExtend) {
      // Extend the window
      state.dailyExtensions[today]++;
      
      return {
        extended: true,
        remainingExtensions: this.config.maxExtensionsPerNight - (extensionsUsed + 1),
        extensionMinutes: this.config.softCloseMinutes
      };
    }
    
    return {
      extended: false,
      remainingExtensions: this.config.maxExtensionsPerNight - extensionsUsed,
      maxReached: !canExtend
    };
  }
  
  /**
   * Set timer for auction event
   */
  setTimer(timerId, callback, delayMs) {
    this.clearTimer(timerId);
    
    const timer = setTimeout(callback, delayMs);
    this.timers.set(timerId, timer);
    
    return timerId;
  }
  
  /**
   * Clear specific timer
   */
  clearTimer(timerId) {
    const timer = this.timers.get(timerId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(timerId);
    }
  }
  
  /**
   * Clear all timers for thread
   */
  clearThreadTimers(threadId) {
    const prefixes = ['payment', 'runnerup', 'lightning', 'sealed'];
    
    prefixes.forEach(prefix => {
      const timerId = `${prefix}_${threadId}`;
      this.clearTimer(timerId);
    });
  }
  
  /**
   * Schedule payment deadline
   */
  schedulePaymentDeadline(threadId, callback, hours = 24) {
    const delayMs = hours * 60 * 60 * 1000;
    return this.setTimer(`payment_${threadId}`, callback, delayMs);
  }
  
  /**
   * Schedule sealed bidding end
   */
  scheduleSealedBiddingEnd(threadId, callback, minutes = 30) {
    const delayMs = minutes * 60 * 1000;
    return this.setTimer(`sealed_${threadId}`, callback, delayMs);
  }
  
  /**
   * Schedule lightning auction end
   */
  scheduleLightningEnd(threadId, callback, hours = 1) {
    const delayMs = hours * 60 * 60 * 1000;
    return this.setTimer(`lightning_${threadId}`, callback, delayMs);
  }
  
  /**
   * Format friendly time message
   */
  formatWindowMessage() {
    if (this.isInBiddingWindow()) {
      const windowEnd = this.getTimeUntilWindowEnd();
      const timeLeft = Math.max(0, windowEnd - Date.now());
      const hours = Math.floor(timeLeft / (1000 * 60 * 60));
      const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
      
      return `✅ Bidding window is open! Closes in ${hours}h ${minutes}m`;
    } else {
      const timeInfo = this.getTimeUntilWindow();
      return `🕐 Bidding window closed. Opens in ${timeInfo.formatted}`;
    }
  }
  
  /**
   * Cleanup expired timers
   */
  cleanup() {
    console.log(`🧹 Cleaned up ${this.timers.size} auction timers`);
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
  }
}

module.exports = AuctionTimerManager;