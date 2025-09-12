/**
 * Simple rate limiter for Discord commands
 * Prevents spam and protects bot from abuse
 */

const userCooldowns = new Map();

// Default cooldowns in milliseconds
const DEFAULT_COOLDOWNS = {
  bid: 5000,        // 5 seconds between bids
  team: 10000,      // 10 seconds for team commands
  shop: 3000,       // 3 seconds for shop
  wallet: 2000,     // 2 seconds for wallet checks
  admin: 1000,      // 1 second for admin commands
  default: 2000     // 2 seconds default
};

class RateLimiter {
  /**
   * Check if user is rate limited for a command
   * @param {string} userId - Discord user ID
   * @param {string} commandName - Name of the command
   * @returns {Object} { limited: boolean, timeLeft: number }
   */
  static check(userId, commandName) {
    const cooldownKey = `${userId}-${commandName}`;
    const cooldownTime = DEFAULT_COOLDOWNS[commandName] || DEFAULT_COOLDOWNS.default;
    
    const now = Date.now();
    const userCooldown = userCooldowns.get(cooldownKey);
    
    if (userCooldown && userCooldown > now) {
      const timeLeft = Math.ceil((userCooldown - now) / 1000);
      return { 
        limited: true, 
        timeLeft,
        message: `⏱️ Please wait ${timeLeft} second${timeLeft > 1 ? 's' : ''} before using this command again.`
      };
    }
    
    // Set new cooldown
    userCooldowns.set(cooldownKey, now + cooldownTime);
    
    // Cleanup old entries periodically
    if (Math.random() < 0.01) { // 1% chance to cleanup
      this.cleanup();
    }
    
    return { limited: false, timeLeft: 0 };
  }
  
  /**
   * Clear cooldown for a user (admin use)
   */
  static clear(userId, commandName = null) {
    if (commandName) {
      userCooldowns.delete(`${userId}-${commandName}`);
    } else {
      // Clear all cooldowns for user
      for (const key of userCooldowns.keys()) {
        if (key.startsWith(userId)) {
          userCooldowns.delete(key);
        }
      }
    }
  }
  
  /**
   * Cleanup expired cooldowns
   */
  static cleanup() {
    const now = Date.now();
    let cleaned = 0;
    
    for (const [key, expiry] of userCooldowns.entries()) {
      if (expiry < now) {
        userCooldowns.delete(key);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      console.log(`🧹 Cleaned up ${cleaned} expired cooldowns`);
    }
  }
  
  /**
   * Get all active cooldowns (for debugging)
   */
  static getActive() {
    const now = Date.now();
    const active = [];
    
    for (const [key, expiry] of userCooldowns.entries()) {
      if (expiry > now) {
        const [userId, command] = key.split('-');
        active.push({
          userId,
          command,
          timeLeft: Math.ceil((expiry - now) / 1000)
        });
      }
    }
    
    return active;
  }
}

module.exports = RateLimiter;