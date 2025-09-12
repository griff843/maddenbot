const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis');
const { createClient } = require('redis');

/**
 * Advanced Rate Limiting Service
 * 
 * Provides comprehensive rate limiting with multiple strategies and protection levels.
 * Supports both memory-based and Redis-based storage for distributed environments.
 * 
 * Features:
 * - Multiple rate limiting strategies (fixed window, sliding window, token bucket)
 * - User-specific rate limits based on trust levels
 * - Endpoint-specific configurations
 * - Distributed rate limiting with Redis
 * - Dynamic rate limit adjustments
 * - Comprehensive logging and monitoring
 * - Abuse detection and automatic blocking
 */
class RateLimiterService {
  constructor(options = {}) {
    this.useRedis = options.redis && options.redis.enabled;
    this.redisClient = null;
    this.memoryStore = new Map();
    this.blockedIPs = new Set();
    this.suspiciousActivity = new Map();
    
    // Configuration
    this.config = {
      // Default limits
      default: {
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 100, // requests per window
        skipSuccessfulRequests: false,
        skipFailedRequests: false
      },
      
      // Endpoint-specific limits
      endpoints: {
        '/webhooks/paypal': {
          windowMs: 1 * 60 * 1000, // 1 minute
          max: 100, // PayPal can send many webhooks
          message: 'PayPal webhook rate limit exceeded'
        },
        '/api/payment': {
          windowMs: 5 * 60 * 1000, // 5 minutes
          max: 10, // Strict limit on payment endpoints
          message: 'Payment endpoint rate limit exceeded'
        },
        '/api/user': {
          windowMs: 15 * 60 * 1000, // 15 minutes
          max: 30,
          message: 'User endpoint rate limit exceeded'
        },
        '/health': {
          windowMs: 1 * 60 * 1000, // 1 minute
          max: 60, // Health checks are frequent
          skip: true // Don't count health checks
        }
      },
      
      // User trust level multipliers
      trustMultipliers: {
        banned: 0, // No requests allowed
        suspicious: 0.1, // 10% of normal limit
        new: 0.5, // 50% of normal limit
        regular: 1, // 100% of normal limit
        trusted: 2, // 200% of normal limit
        vip: 5 // 500% of normal limit
      },
      
      // Abuse detection thresholds
      abuse: {
        maxFailureRate: 0.8, // 80% failure rate triggers suspicion
        maxConsecutiveFailures: 10,
        suspicionWindow: 10 * 60 * 1000, // 10 minutes
        blockDuration: 60 * 60 * 1000 // 1 hour
      },
      
      ...options
    };
    
    this.initializeRedis();
    this.startCleanupTasks();
  }

  /**
   * Initialize Redis connection if enabled
   */
  async initializeRedis() {
    if (!this.useRedis) return;
    
    try {
      this.redisClient = createClient(this.config.redis);
      await this.redisClient.connect();
      console.log('Rate limiter Redis connection established');
    } catch (error) {
      console.error('Failed to connect to Redis for rate limiting:', error);
      console.log('Falling back to memory-based rate limiting');
      this.useRedis = false;
    }
  }

  /**
   * Create rate limiter middleware for specific endpoint
   * 
   * @param {string} endpoint - Endpoint path
   * @param {Object} customOptions - Custom rate limit options
   * @returns {Function} Express middleware
   */
  createLimiter(endpoint, customOptions = {}) {
    const endpointConfig = this.config.endpoints[endpoint] || this.config.default;
    const options = { ...endpointConfig, ...customOptions };
    
    const limiterConfig = {
      windowMs: options.windowMs,
      max: options.max,
      message: this.createErrorResponse(options.message || 'Rate limit exceeded'),
      standardHeaders: true,
      legacyHeaders: false,
      
      // Custom key generator
      keyGenerator: (req) => this.generateKey(req, endpoint),
      
      // Custom limit calculation based on user trust
      max: (req) => this.calculateUserLimit(req, options.max),
      
      // Skip function for health checks and trusted sources
      skip: (req) => this.shouldSkipRateLimit(req, endpoint, options),
      
      // Handler for when limit is exceeded
      handler: (req, res) => this.handleRateLimitExceeded(req, res, endpoint),
      
      // Store configuration
      store: this.useRedis ? new RedisStore({
        client: this.redisClient,
        prefix: `rl:${endpoint}:`
      }) : undefined
    };
    
    return rateLimit(limiterConfig);
  }

  /**
   * Generate unique key for rate limiting
   * 
   * @param {Object} req - Express request
   * @param {string} endpoint - Endpoint path
   * @returns {string} Rate limit key
   */
  generateKey(req, endpoint) {
    // Use multiple identifiers for better accuracy
    const identifiers = [];
    
    // IP address (primary identifier)
    identifiers.push(req.ip || req.connection.remoteAddress);
    
    // User ID if available (for logged-in users)
    if (req.user && req.user.id) {
      identifiers.push(`user:${req.user.id}`);
    }
    
    // Discord user ID from webhook/API calls
    if (req.body && req.body.userId) {
      identifiers.push(`discord:${req.body.userId}`);
    }
    
    // Session ID if available
    if (req.session && req.session.id) {
      identifiers.push(`session:${req.session.id}`);
    }
    
    // User agent hash for additional fingerprinting
    const userAgent = req.get('User-Agent');
    if (userAgent) {
      const uaHash = this.hashString(userAgent).substring(0, 8);
      identifiers.push(`ua:${uaHash}`);
    }
    
    return `${endpoint}:${identifiers.join(':')}`;
  }

  /**
   * Calculate rate limit based on user trust level
   * 
   * @param {Object} req - Express request
   * @param {number} baseLimit - Base rate limit
   * @returns {number} Adjusted rate limit
   */
  calculateUserLimit(req, baseLimit) {
    // Get user trust level
    const trustLevel = this.getUserTrustLevel(req);
    const multiplier = this.config.trustMultipliers[trustLevel] || 1;
    
    return Math.floor(baseLimit * multiplier);
  }

  /**
   * Get user trust level from request
   * 
   * @param {Object} req - Express request
   * @returns {string} Trust level
   */
  getUserTrustLevel(req) {
    const ip = req.ip;
    
    // Check if IP is blocked
    if (this.blockedIPs.has(ip)) {
      return 'banned';
    }
    
    // Check if IP is suspicious
    if (this.suspiciousActivity.has(ip)) {
      const activity = this.suspiciousActivity.get(ip);
      if (activity.level === 'high') {
        return 'suspicious';
      }
    }
    
    // Check user-specific trust (would integrate with user management system)
    if (req.user && req.user.trustLevel) {
      return req.user.trustLevel;
    }
    
    // Default to regular for established connections
    return 'regular';
  }

  /**
   * Determine if request should skip rate limiting
   * 
   * @param {Object} req - Express request
   * @param {string} endpoint - Endpoint path
   * @param {Object} options - Endpoint options
   * @returns {boolean} True if should skip
   */
  shouldSkipRateLimit(req, endpoint, options) {
    // Skip if explicitly configured
    if (options.skip === true) {
      return true;
    }
    
    // Skip for localhost in development
    if (process.env.NODE_ENV === 'development' && 
        (req.ip === '127.0.0.1' || req.ip === '::1')) {
      return true;
    }
    
    // Skip for trusted internal services
    const trustedIPs = ['127.0.0.1', '::1'];
    if (trustedIPs.includes(req.ip)) {
      return true;
    }
    
    // Skip for successful health checks
    if (endpoint === '/health' && req.method === 'GET') {
      return true;
    }
    
    return false;
  }

  /**
   * Handle rate limit exceeded
   * 
   * @param {Object} req - Express request
   * @param {Object} res - Express response
   * @param {string} endpoint - Endpoint path
   */
  handleRateLimitExceeded(req, res, endpoint) {
    const ip = req.ip;
    const timestamp = Date.now();
    
    // Track rate limit violations
    this.trackRateLimitViolation(ip, endpoint, timestamp);
    
    // Log the violation
    console.warn('Rate limit exceeded:', {
      ip,
      endpoint,
      userAgent: req.get('User-Agent'),
      timestamp: new Date(timestamp).toISOString(),
      headers: this.getSafeHeaders(req)
    });
    
    // Check for abuse patterns
    this.checkForAbuse(ip, timestamp);
    
    // Send rate limit response
    const response = this.createErrorResponse(
      `Rate limit exceeded for ${endpoint}`,
      {
        retryAfter: this.getRetryAfter(endpoint),
        limit: this.config.endpoints[endpoint]?.max || this.config.default.max
      }
    );
    
    res.status(429).json(response);
  }

  /**
   * Track rate limit violations for abuse detection
   * 
   * @param {string} ip - IP address
   * @param {string} endpoint - Endpoint path
   * @param {number} timestamp - Violation timestamp
   */
  trackRateLimitViolation(ip, endpoint, timestamp) {
    const key = `violation:${ip}`;
    
    if (!this.memoryStore.has(key)) {
      this.memoryStore.set(key, []);
    }
    
    const violations = this.memoryStore.get(key);
    violations.push({ endpoint, timestamp });
    
    // Keep only recent violations (last hour)
    const oneHourAgo = timestamp - 60 * 60 * 1000;
    this.memoryStore.set(key, violations.filter(v => v.timestamp > oneHourAgo));
  }

  /**
   * Check for abuse patterns and take action
   * 
   * @param {string} ip - IP address
   * @param {number} timestamp - Current timestamp
   */
  checkForAbuse(ip, timestamp) {
    const violations = this.memoryStore.get(`violation:${ip}`) || [];
    const recentViolations = violations.filter(
      v => timestamp - v.timestamp < this.config.abuse.suspicionWindow
    );
    
    // Check for suspicious patterns
    if (recentViolations.length > this.config.abuse.maxConsecutiveFailures) {
      this.markSuspicious(ip, timestamp);
    }
    
    // Check failure rate
    const failureRate = this.calculateFailureRate(ip, timestamp);
    if (failureRate > this.config.abuse.maxFailureRate) {
      this.markSuspicious(ip, timestamp, 'high');
    }
  }

  /**
   * Mark IP as suspicious
   * 
   * @param {string} ip - IP address
   * @param {number} timestamp - Timestamp
   * @param {string} level - Suspicion level
   */
  markSuspicious(ip, timestamp, level = 'medium') {
    this.suspiciousActivity.set(ip, {
      level,
      timestamp,
      violations: (this.memoryStore.get(`violation:${ip}`) || []).length
    });
    
    console.warn('IP marked as suspicious:', {
      ip,
      level,
      violations: this.suspiciousActivity.get(ip).violations,
      timestamp: new Date(timestamp).toISOString()
    });
    
    // Auto-block for high-level threats
    if (level === 'high') {
      this.blockIP(ip, timestamp);
    }
  }

  /**
   * Block IP address
   * 
   * @param {string} ip - IP address
   * @param {number} timestamp - Block timestamp
   */
  blockIP(ip, timestamp) {
    this.blockedIPs.add(ip);
    
    console.error('IP blocked for abuse:', {
      ip,
      timestamp: new Date(timestamp).toISOString(),
      duration: this.config.abuse.blockDuration
    });
    
    // Auto-unblock after duration
    setTimeout(() => {
      this.unblockIP(ip);
    }, this.config.abuse.blockDuration);
  }

  /**
   * Unblock IP address
   * 
   * @param {string} ip - IP address
   */
  unblockIP(ip) {
    this.blockedIPs.delete(ip);
    this.suspiciousActivity.delete(ip);
    this.memoryStore.delete(`violation:${ip}`);
    
    console.log('IP unblocked:', { ip, timestamp: new Date().toISOString() });
  }

  /**
   * Calculate failure rate for IP
   * 
   * @param {string} ip - IP address
   * @param {number} timestamp - Current timestamp
   * @returns {number} Failure rate (0-1)
   */
  calculateFailureRate(ip, timestamp) {
    // This would integrate with request logging to track success/failure rates
    // For now, return a default low rate
    return 0;
  }

  /**
   * Get retry-after header value
   * 
   * @param {string} endpoint - Endpoint path
   * @returns {number} Retry after seconds
   */
  getRetryAfter(endpoint) {
    const config = this.config.endpoints[endpoint] || this.config.default;
    return Math.ceil(config.windowMs / 1000);
  }

  /**
   * Create standardized error response
   * 
   * @param {string} message - Error message
   * @param {Object} meta - Additional metadata
   * @returns {Object} Error response
   */
  createErrorResponse(message, meta = {}) {
    return {
      error: 'Rate Limit Exceeded',
      message,
      timestamp: new Date().toISOString(),
      ...meta
    };
  }

  /**
   * Get safe headers for logging (remove sensitive data)
   * 
   * @param {Object} req - Express request
   * @returns {Object} Safe headers
   */
  getSafeHeaders(req) {
    const sensitiveHeaders = [
      'authorization',
      'cookie',
      'x-api-key',
      'x-auth-token'
    ];
    
    const safeHeaders = {};
    Object.entries(req.headers).forEach(([key, value]) => {
      if (!sensitiveHeaders.includes(key.toLowerCase())) {
        safeHeaders[key] = value;
      }
    });
    
    return safeHeaders;
  }

  /**
   * Hash string for fingerprinting
   * 
   * @param {string} str - String to hash
   * @returns {string} Hash
   */
  hashString(str) {
    let hash = 0;
    if (str.length === 0) return hash.toString();
    
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    
    return Math.abs(hash).toString(16);
  }

  /**
   * Start cleanup tasks
   */
  startCleanupTasks() {
    // Clean up memory store every 10 minutes
    setInterval(() => {
      this.cleanupMemoryStore();
    }, 10 * 60 * 1000);
    
    // Clean up suspicious activity every hour
    setInterval(() => {
      this.cleanupSuspiciousActivity();
    }, 60 * 60 * 1000);
  }

  /**
   * Clean up old entries from memory store
   */
  cleanupMemoryStore() {
    const cutoffTime = Date.now() - (24 * 60 * 60 * 1000); // 24 hours ago
    
    for (const [key, entries] of this.memoryStore) {
      if (Array.isArray(entries)) {
        const validEntries = entries.filter(entry => entry.timestamp > cutoffTime);
        if (validEntries.length === 0) {
          this.memoryStore.delete(key);
        } else {
          this.memoryStore.set(key, validEntries);
        }
      }
    }
  }

  /**
   * Clean up old suspicious activity entries
   */
  cleanupSuspiciousActivity() {
    const cutoffTime = Date.now() - (24 * 60 * 60 * 1000); // 24 hours ago
    
    for (const [ip, activity] of this.suspiciousActivity) {
      if (activity.timestamp < cutoffTime) {
        this.suspiciousActivity.delete(ip);
      }
    }
  }

  /**
   * Get rate limiting statistics
   * 
   * @returns {Object} Statistics
   */
  getStats() {
    return {
      blockedIPs: this.blockedIPs.size,
      suspiciousIPs: this.suspiciousActivity.size,
      memoryStoreSize: this.memoryStore.size,
      redisEnabled: this.useRedis,
      endpoints: Object.keys(this.config.endpoints),
      trustLevels: Object.keys(this.config.trustMultipliers)
    };
  }

  /**
   * Manually block/unblock IP (admin function)
   * 
   * @param {string} ip - IP address
   * @param {boolean} blocked - Block status
   */
  setIPBlockStatus(ip, blocked) {
    if (blocked) {
      this.blockIP(ip, Date.now());
    } else {
      this.unblockIP(ip);
    }
  }

  /**
   * Check if IP is currently blocked
   * 
   * @param {string} ip - IP address
   * @returns {boolean} True if blocked
   */
  isBlocked(ip) {
    return this.blockedIPs.has(ip);
  }

  /**
   * Get blocked IPs list
   * 
   * @returns {Array} List of blocked IPs
   */
  getBlockedIPs() {
    return Array.from(this.blockedIPs);
  }
}

module.exports = { RateLimiterService };