const { PermissionFlagsBits } = require('discord.js');

const COMMISSIONER_ROLES = [
  'commissioner',
  'admin', 
  'administrator',
  'moderator',
  'mod',
  'staff'
];

const PERMISSION_LEVELS = {
  PLAYER: 'PLAYER',
  COMMISSIONER: 'COMMISSIONER', 
  ADMIN: 'ADMIN'
};

class PermissionManager {
  constructor() {
    this.commissionerCache = new Map(); // Cache commissioner status to reduce lookups
  }

  /**
   * Check if user has commissioner permissions
   */
  isCommissioner(member) {
    if (!member || !member.roles) return false;
    
    // Check cache first
    const userId = member.user.id;
    if (this.commissionerCache.has(userId)) {
      return this.commissionerCache.get(userId);
    }

    // Check for administrator permission
    if (member.permissions.has(PermissionFlagsBits.Administrator)) {
      this.commissionerCache.set(userId, true);
      return true;
    }

    // Check for commissioner roles
    const hasCommissionerRole = member.roles.cache.some(role => 
      COMMISSIONER_ROLES.some(commRole => 
        role.name.toLowerCase().includes(commRole)
      )
    );

    this.commissionerCache.set(userId, hasCommissionerRole);
    return hasCommissionerRole;
  }

  /**
   * Check if user has admin permissions
   */
  isAdmin(member) {
    if (!member || !member.permissions) return false;
    return member.permissions.has(PermissionFlagsBits.Administrator);
  }

  /**
   * Get user's permission level
   */
  getPermissionLevel(member) {
    if (this.isAdmin(member)) {
      return PERMISSION_LEVELS.ADMIN;
    } else if (this.isCommissioner(member)) {
      return PERMISSION_LEVELS.COMMISSIONER;
    } else {
      return PERMISSION_LEVELS.PLAYER;
    }
  }

  /**
   * Check if user can perform a specific action
   */
  canPerformAction(member, action) {
    const level = this.getPermissionLevel(member);
    
    const actionPermissions = {
      // Player actions
      'create_transaction': [PERMISSION_LEVELS.PLAYER, PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'submit_payment_proof': [PERMISSION_LEVELS.PLAYER, PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'view_own_transactions': [PERMISSION_LEVELS.PLAYER, PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      
      // Commissioner actions
      'verify_payment': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'mark_implementing': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'complete_transaction': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'view_pending_payments': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'view_pending_implementations': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      'view_audit_trail': [PERMISSION_LEVELS.COMMISSIONER, PERMISSION_LEVELS.ADMIN],
      
      // Admin actions  
      'create_rollback': [PERMISSION_LEVELS.ADMIN],
      'view_all_transactions': [PERMISSION_LEVELS.ADMIN],
      'manage_commissioners': [PERMISSION_LEVELS.ADMIN],
      'system_settings': [PERMISSION_LEVELS.ADMIN]
    };

    const requiredLevels = actionPermissions[action];
    return requiredLevels && requiredLevels.includes(level);
  }

  /**
   * Validate user can access a transaction
   */
  canAccessTransaction(member, transaction, action = 'view') {
    const level = this.getPermissionLevel(member);
    
    // Admins and commissioners can access any transaction
    if (level === PERMISSION_LEVELS.ADMIN || level === PERMISSION_LEVELS.COMMISSIONER) {
      return true;
    }
    
    // Players can only access their own transactions
    if (level === PERMISSION_LEVELS.PLAYER) {
      return transaction.userId === member.user.id;
    }
    
    return false;
  }

  /**
   * Get error message for insufficient permissions
   */
  getPermissionErrorMessage(requiredLevel) {
    const messages = {
      [PERMISSION_LEVELS.COMMISSIONER]: 'This command requires commissioner permissions.',
      [PERMISSION_LEVELS.ADMIN]: 'This command requires administrator permissions.'
    };
    
    return messages[requiredLevel] || 'You do not have permission to perform this action.';
  }

  /**
   * Clear permission cache for a user (call when roles change)
   */
  clearUserCache(userId) {
    this.commissionerCache.delete(userId);
  }

  /**
   * Clear all permission cache
   */
  clearCache() {
    this.commissionerCache.clear();
  }

  /**
   * Rate limiting for sensitive operations
   */
  createRateLimiter() {
    const rateLimits = new Map();
    const RATE_LIMIT_WINDOW = 60000; // 1 minute
    const MAX_ACTIONS = {
      [PERMISSION_LEVELS.PLAYER]: 5,        // 5 actions per minute
      [PERMISSION_LEVELS.COMMISSIONER]: 20,  // 20 actions per minute  
      [PERMISSION_LEVELS.ADMIN]: 50         // 50 actions per minute
    };

    return {
      checkRateLimit: (userId, permissionLevel) => {
        const now = Date.now();
        const userKey = `${userId}_${permissionLevel}`;
        
        if (!rateLimits.has(userKey)) {
          rateLimits.set(userKey, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
          return true;
        }
        
        const userLimit = rateLimits.get(userKey);
        
        // Reset if window expired
        if (now > userLimit.resetTime) {
          rateLimits.set(userKey, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
          return true;
        }
        
        // Check if under limit
        const maxAllowed = MAX_ACTIONS[permissionLevel] || MAX_ACTIONS[PERMISSION_LEVELS.PLAYER];
        if (userLimit.count < maxAllowed) {
          userLimit.count++;
          return true;
        }
        
        return false; // Rate limited
      },
      
      getRemainingTime: (userId, permissionLevel) => {
        const userKey = `${userId}_${permissionLevel}`;
        const userLimit = rateLimits.get(userKey);
        
        if (!userLimit) return 0;
        
        const remainingMs = userLimit.resetTime - Date.now();
        return Math.max(0, Math.ceil(remainingMs / 1000)); // Return seconds
      }
    };
  }
}

module.exports = {
  PermissionManager,
  PERMISSION_LEVELS,
  COMMISSIONER_ROLES
};