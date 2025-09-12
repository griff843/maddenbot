/**
 * Permission Validation Service
 * 
 * Provides comprehensive permission validation for Discord bot operations,
 * ensuring users can only access resources and perform actions they're authorized for.
 * 
 * Features:
 * - Role-based access control (RBAC)
 * - Resource-specific permissions
 * - Context-aware authorization
 * - Permission caching
 * - Audit logging
 * - Dynamic permission updates
 */
class PermissionValidator {
  constructor(securityManager, config = {}) {
    this.securityManager = securityManager;
    this.permissionCache = new Map();
    this.roleHierarchy = new Map();
    
    this.config = {
      cacheTimeout: 5 * 60 * 1000, // 5 minutes
      maxCacheSize: 1000,
      defaultDenyAll: true,
      auditPermissions: true,
      ...config
    };
    
    this.initializeRoleHierarchy();
    this.startCacheCleanup();
  }

  /**
   * Initialize role hierarchy and permissions
   */
  initializeRoleHierarchy() {
    // Define role hierarchy (higher numbers have more permissions)
    this.roleHierarchy.set('member', {
      level: 1,
      permissions: [
        'view_own_transactions',
        'create_transactions',
        'submit_payment_proof',
        'view_shop',
        'use_basic_commands'
      ]
    });
    
    this.roleHierarchy.set('trusted', {
      level: 2,
      permissions: [
        ...this.roleHierarchy.get('member').permissions,
        'auto_approval_eligible',
        'priority_queue',
        'view_trust_level'
      ]
    });
    
    this.roleHierarchy.set('moderator', {
      level: 3,
      permissions: [
        ...this.roleHierarchy.get('trusted').permissions,
        'view_user_transactions',
        'moderate_chat',
        'kick_members',
        'manage_teams'
      ]
    });
    
    this.roleHierarchy.set('commissioner', {
      level: 4,
      permissions: [
        ...this.roleHierarchy.get('moderator').permissions,
        'verify_payments',
        'approve_transactions',
        'reject_transactions',
        'manage_store',
        'view_all_transactions',
        'create_rollbacks',
        'manage_users',
        'access_admin_panel',
        'bulk_operations'
      ]
    });
    
    this.roleHierarchy.set('admin', {
      level: 5,
      permissions: [
        ...this.roleHierarchy.get('commissioner').permissions,
        'system_admin',
        'manage_commissioners',
        'view_security_logs',
        'emergency_actions',
        'database_access',
        'server_management'
      ]
    });
  }

  /**
   * Validate user permission for an action
   * 
   * @param {Object} user - User object (Discord user/member)
   * @param {string} permission - Permission to check
   * @param {Object} context - Additional context (resource, guild, etc.)
   * @returns {Promise<Object>} Validation result
   */
  async validatePermission(user, permission, context = {}) {
    const startTime = Date.now();
    
    try {
      // Get user roles and permissions
      const userRoles = await this.getUserRoles(user, context);
      const userPermissions = this.getUserPermissions(userRoles);
      
      // Check if user has the required permission
      const hasPermission = this.checkPermission(userPermissions, permission, context);
      
      // Apply context-specific rules
      const contextValidation = await this.validateContext(user, permission, context, hasPermission);
      
      const result = {
        allowed: contextValidation.allowed,
        reason: contextValidation.reason || (hasPermission ? 'Permission granted' : 'Permission denied'),
        userRole: this.getHighestRole(userRoles),
        requiredPermission: permission,
        context: this.sanitizeContext(context),
        duration: Date.now() - startTime
      };
      
      // Audit logging
      if (this.config.auditPermissions && this.securityManager) {
        await this.securityManager.logSecurityEvent(
          'PERMISSION_CHECK',
          result.allowed ? 'LOW' : 'MEDIUM',
          {
            permission,
            allowed: result.allowed,
            reason: result.reason,
            userRole: result.userRole,
            userId: user.id,
            username: user.username || user.user?.username
          },
          context
        );
      }
      
      return result;
      
    } catch (error) {
      console.error('Permission validation error:', error);
      
      // Log security error
      if (this.securityManager) {
        await this.securityManager.logSecurityEvent(
          'PERMISSION_ERROR',
          'HIGH',
          {
            permission,
            error: error.message,
            userId: user.id
          },
          context
        );
      }
      
      // Fail secure - deny by default
      return {
        allowed: false,
        reason: 'Permission validation error',
        error: error.message,
        duration: Date.now() - startTime
      };
    }
  }

  /**
   * Get user roles from Discord guild member
   * 
   * @param {Object} user - Discord user/member
   * @param {Object} context - Context with guild information
   * @returns {Promise<Array>} User roles
   */
  async getUserRoles(user, context) {
    const cacheKey = `roles:${user.id}:${context.guildId || 'unknown'}`;
    
    // Check cache first
    const cached = this.permissionCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < this.config.cacheTimeout) {
      return cached.roles;
    }
    
    let roles = ['member']; // Default role
    
    try {
      // Get roles from Discord guild member
      if (context.member && context.member.roles) {
        const memberRoles = context.member.roles.cache || context.member.roles;
        
        // Check for admin role
        if (memberRoles.some(role => 
          role.name.toLowerCase().includes('admin') ||
          role.name.toLowerCase().includes('owner')
        )) {
          roles = ['admin'];
        }
        // Check for commissioner role
        else if (memberRoles.some(role => 
          role.name.toLowerCase().includes('commissioner')
        )) {
          roles = ['commissioner'];
        }
        // Check for moderator role
        else if (memberRoles.some(role => 
          role.name.toLowerCase().includes('moderator') ||
          role.name.toLowerCase().includes('mod')
        )) {
          roles = ['moderator'];
        }
        // Check for trusted role (could be based on trust system)
        else if (await this.checkTrustedStatus(user.id)) {
          roles = ['trusted'];
        }
      }
      
      // Cache the roles
      this.permissionCache.set(cacheKey, {
        roles,
        timestamp: Date.now()
      });
      
      // Limit cache size
      if (this.permissionCache.size > this.config.maxCacheSize) {
        const oldestKey = this.permissionCache.keys().next().value;
        this.permissionCache.delete(oldestKey);
      }
      
    } catch (error) {
      console.error('Error getting user roles:', error);
      // Return default role on error
    }
    
    return roles;
  }

  /**
   * Check if user has trusted status
   * 
   * @param {string} userId - Discord user ID
   * @returns {Promise<boolean>} True if trusted
   */
  async checkTrustedStatus(userId) {
    try {
      // This would integrate with the trust manager system
      const { TrustManager } = require('../data/trust-manager');
      const trustManager = new TrustManager();
      const trustProfile = await trustManager.getUserTrustProfile(userId);
      
      return trustProfile.trustLevel >= 75; // 75+ trust score = trusted
    } catch (error) {
      return false;
    }
  }

  /**
   * Get all permissions for user roles
   * 
   * @param {Array} roles - User roles
   * @returns {Set} Set of permissions
   */
  getUserPermissions(roles) {
    const permissions = new Set();
    
    for (const role of roles) {
      const roleConfig = this.roleHierarchy.get(role);
      if (roleConfig) {
        roleConfig.permissions.forEach(permission => {
          permissions.add(permission);
        });
      }
    }
    
    return permissions;
  }

  /**
   * Check if permissions include required permission
   * 
   * @param {Set} userPermissions - User's permissions
   * @param {string} requiredPermission - Required permission
   * @param {Object} context - Context for permission check
   * @returns {boolean} True if permission granted
   */
  checkPermission(userPermissions, requiredPermission, context) {
    // Direct permission check
    if (userPermissions.has(requiredPermission)) {
      return true;
    }
    
    // Check for admin override
    if (userPermissions.has('system_admin')) {
      return true;
    }
    
    // Check for wildcard permissions
    const permissionParts = requiredPermission.split('_');
    for (let i = permissionParts.length; i > 0; i--) {
      const wildcardPermission = permissionParts.slice(0, i).join('_') + '_*';
      if (userPermissions.has(wildcardPermission)) {
        return true;
      }
    }
    
    return false;
  }

  /**
   * Validate context-specific rules
   * 
   * @param {Object} user - User object
   * @param {string} permission - Permission being checked
   * @param {Object} context - Context object
   * @param {boolean} hasBasicPermission - Whether basic permission check passed
   * @returns {Promise<Object>} Context validation result
   */
  async validateContext(user, permission, context, hasBasicPermission) {
    // If basic permission failed, context won't help
    if (!hasBasicPermission) {
      return { allowed: false, reason: 'Insufficient permissions' };
    }
    
    // Resource-specific validation
    if (context.resourceType === 'transaction') {
      return await this.validateTransactionAccess(user, context, permission);
    }
    
    if (context.resourceType === 'user_data') {
      return await this.validateUserDataAccess(user, context, permission);
    }
    
    if (context.resourceType === 'admin_panel') {
      return await this.validateAdminAccess(user, context, permission);
    }
    
    // Rate limiting check for sensitive operations
    if (this.isSensitiveOperation(permission)) {
      const rateLimitResult = await this.checkOperationRateLimit(user, permission);
      if (!rateLimitResult.allowed) {
        return rateLimitResult;
      }
    }
    
    // Time-based restrictions
    if (context.timeRestricted) {
      const timeResult = this.validateTimeRestrictions(context);
      if (!timeResult.allowed) {
        return timeResult;
      }
    }
    
    return { allowed: true };
  }

  /**
   * Validate transaction access
   * 
   * @param {Object} user - User object
   * @param {Object} context - Context with transaction info
   * @param {string} permission - Permission being checked
   * @returns {Promise<Object>} Validation result
   */
  async validateTransactionAccess(user, context, permission) {
    const transaction = context.transaction;
    
    // Users can only access their own transactions unless they have elevated permissions
    if (permission === 'view_own_transactions') {
      if (transaction && transaction.userId !== user.id) {
        return { 
          allowed: false, 
          reason: 'Can only view own transactions' 
        };
      }
    }
    
    // Transaction state validation
    if (permission === 'submit_payment_proof') {
      if (transaction && transaction.status !== 'PENDING') {
        return { 
          allowed: false, 
          reason: `Cannot submit payment proof for transaction in ${transaction.status} status` 
        };
      }
    }
    
    return { allowed: true };
  }

  /**
   * Validate user data access
   * 
   * @param {Object} user - User object
   * @param {Object} context - Context with user data info
   * @param {string} permission - Permission being checked
   * @returns {Object} Validation result
   */
  async validateUserDataAccess(user, context, permission) {
    const targetUserId = context.targetUserId;
    
    // Users can access their own data
    if (targetUserId === user.id) {
      return { allowed: true };
    }
    
    // Check if user has elevated permissions for accessing other user's data
    const userRoles = await this.getUserRoles(user, context);
    const userPermissions = this.getUserPermissions(userRoles);
    
    if (userPermissions.has('view_user_data') || userPermissions.has('system_admin')) {
      return { allowed: true };
    }
    
    return { 
      allowed: false, 
      reason: 'Cannot access other users\' data' 
    };
  }

  /**
   * Validate admin panel access
   * 
   * @param {Object} user - User object
   * @param {Object} context - Context
   * @param {string} permission - Permission being checked
   * @returns {Object} Validation result
   */
  async validateAdminAccess(user, context, permission) {
    // Admin panel requires commissioner+ permissions
    const userRoles = await this.getUserRoles(user, context);
    const highestRole = this.getHighestRole(userRoles);
    const roleLevel = this.roleHierarchy.get(highestRole)?.level || 0;
    
    if (roleLevel < 4) { // Commissioner level
      return { 
        allowed: false, 
        reason: 'Admin panel access requires Commissioner permissions' 
      };
    }
    
    return { allowed: true };
  }

  /**
   * Check if operation is sensitive and requires rate limiting
   * 
   * @param {string} permission - Permission
   * @returns {boolean} True if sensitive
   */
  isSensitiveOperation(permission) {
    const sensitiveOperations = [
      'bulk_operations',
      'create_rollbacks',
      'emergency_actions',
      'database_access',
      'manage_commissioners'
    ];
    
    return sensitiveOperations.includes(permission);
  }

  /**
   * Check rate limits for sensitive operations
   * 
   * @param {Object} user - User object
   * @param {string} permission - Permission
   * @returns {Promise<Object>} Rate limit result
   */
  async checkOperationRateLimit(user, permission) {
    const rateLimitKey = `sensitive_op:${user.id}:${permission}`;
    const now = Date.now();
    const timeWindow = 60 * 1000; // 1 minute
    const maxOperations = 5; // Max 5 sensitive operations per minute
    
    if (!this.operationCounts) {
      this.operationCounts = new Map();
    }
    
    const userOps = this.operationCounts.get(rateLimitKey) || [];
    const recentOps = userOps.filter(timestamp => now - timestamp < timeWindow);
    
    if (recentOps.length >= maxOperations) {
      return {
        allowed: false,
        reason: `Rate limit exceeded for ${permission} (${maxOperations} per minute)`
      };
    }
    
    // Update operation count
    recentOps.push(now);
    this.operationCounts.set(rateLimitKey, recentOps);
    
    return { allowed: true };
  }

  /**
   * Validate time-based restrictions
   * 
   * @param {Object} context - Context with time restrictions
   * @returns {Object} Validation result
   */
  validateTimeRestrictions(context) {
    if (!context.allowedHours) {
      return { allowed: true };
    }
    
    const currentHour = new Date().getHours();
    const { start, end } = context.allowedHours;
    
    let allowed = false;
    if (start <= end) {
      // Same day range (e.g., 9-17)
      allowed = currentHour >= start && currentHour <= end;
    } else {
      // Overnight range (e.g., 22-6)
      allowed = currentHour >= start || currentHour <= end;
    }
    
    if (!allowed) {
      return {
        allowed: false,
        reason: `Operation only allowed between ${start}:00 and ${end}:00`
      };
    }
    
    return { allowed: true };
  }

  /**
   * Get highest role from user roles
   * 
   * @param {Array} roles - User roles
   * @returns {string} Highest role
   */
  getHighestRole(roles) {
    let highestRole = 'member';
    let highestLevel = 0;
    
    for (const role of roles) {
      const roleConfig = this.roleHierarchy.get(role);
      if (roleConfig && roleConfig.level > highestLevel) {
        highestLevel = roleConfig.level;
        highestRole = role;
      }
    }
    
    return highestRole;
  }

  /**
   * Sanitize context for logging
   * 
   * @param {Object} context - Context object
   * @returns {Object} Sanitized context
   */
  sanitizeContext(context) {
    const sensitiveFields = ['password', 'token', 'secret', 'key'];
    const sanitized = {};
    
    Object.entries(context).forEach(([key, value]) => {
      if (sensitiveFields.some(field => key.toLowerCase().includes(field))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = '[OBJECT]';
      } else {
        sanitized[key] = value;
      }
    });
    
    return sanitized;
  }

  /**
   * Start cache cleanup task
   */
  startCacheCleanup() {
    setInterval(() => {
      const now = Date.now();
      for (const [key, value] of this.permissionCache) {
        if (now - value.timestamp > this.config.cacheTimeout) {
          this.permissionCache.delete(key);
        }
      }
    }, 5 * 60 * 1000); // Clean up every 5 minutes
  }

  /**
   * Create permission middleware for Express
   * 
   * @param {string} requiredPermission - Required permission
   * @param {Object} options - Middleware options
   * @returns {Function} Express middleware
   */
  createMiddleware(requiredPermission, options = {}) {
    return async (req, res, next) => {
      try {
        // Extract user from request (would depend on authentication system)
        const user = req.user || req.body.user;
        if (!user) {
          return res.status(401).json({
            error: 'Authentication required',
            timestamp: new Date().toISOString()
          });
        }
        
        // Validate permission
        const result = await this.validatePermission(user, requiredPermission, {
          ...options.context,
          ip: req.ip,
          userAgent: req.get('User-Agent'),
          path: req.path,
          method: req.method
        });
        
        if (result.allowed) {
          req.userPermissions = result;
          next();
        } else {
          res.status(403).json({
            error: 'Permission denied',
            reason: result.reason,
            requiredPermission,
            timestamp: new Date().toISOString()
          });
        }
        
      } catch (error) {
        console.error('Permission middleware error:', error);
        res.status(500).json({
          error: 'Permission validation error',
          timestamp: new Date().toISOString()
        });
      }
    };
  }

  /**
   * Get permission statistics
   * 
   * @returns {Object} Statistics
   */
  getStats() {
    return {
      cachedPermissions: this.permissionCache.size,
      roleHierarchy: Array.from(this.roleHierarchy.keys()),
      operationCounts: this.operationCounts ? this.operationCounts.size : 0,
      config: {
        cacheTimeout: this.config.cacheTimeout,
        maxCacheSize: this.config.maxCacheSize,
        auditEnabled: this.config.auditPermissions
      }
    };
  }

  /**
   * Clear permission cache (for testing/maintenance)
   */
  clearCache() {
    this.permissionCache.clear();
    if (this.operationCounts) {
      this.operationCounts.clear();
    }
  }

  /**
   * Add custom role with permissions
   * 
   * @param {string} roleName - Role name
   * @param {number} level - Role level
   * @param {Array} permissions - Role permissions
   */
  addCustomRole(roleName, level, permissions) {
    this.roleHierarchy.set(roleName, {
      level,
      permissions
    });
  }
}

module.exports = { PermissionValidator };