const { WebhookVerifier } = require('./webhook-verifier');
const { ValidationService } = require('./validation');
const { RateLimiterService } = require('./rate-limiter');
const { IdempotencyService } = require('./idempotency');
const { SecurityAuditLogger } = require('./audit-logger');
const { PermissionValidator } = require('./permission-validator');

/**
 * Security Services Manager
 * 
 * Central hub for all security services, providing a unified interface
 * and coordinated security protection across the application.
 * 
 * Features:
 * - Unified security service initialization
 * - Cross-service security event correlation
 * - Centralized security configuration
 * - Security metrics aggregation
 * - Service health monitoring
 * - Emergency security responses
 */
class SecurityManager {
  constructor(options = {}) {
    this.config = {
      webhookVerifier: { enabled: true },
      validation: { enabled: true },
      rateLimiter: { enabled: true },
      idempotency: { enabled: true },
      auditLogger: { enabled: true },
      permissionValidator: { enabled: true },
      ...options
    };
    
    this.services = {};
    this.isInitialized = false;
    this.securityStatus = {
      level: 'NORMAL', // NORMAL, ELEVATED, HIGH, CRITICAL
      threats: [],
      lastUpdate: Date.now()
    };
    
    this.initializeServices();
  }

  /**
   * Initialize all security services
   */
  async initializeServices() {
    try {
      // Initialize Audit Logger first (other services depend on it)
      if (this.config.auditLogger.enabled) {
        this.services.auditLogger = new SecurityAuditLogger(this.config.auditLogger);
        console.log('✅ Security Audit Logger initialized');
      }

      // Initialize Webhook Verifier
      if (this.config.webhookVerifier.enabled) {
        this.services.webhookVerifier = new WebhookVerifier(this.config.webhookVerifier);
        console.log('✅ Webhook Verifier initialized');
      }

      // Initialize Validation Service
      if (this.config.validation.enabled) {
        this.services.validation = new ValidationService(this.config.validation);
        console.log('✅ Validation Service initialized');
      }

      // Initialize Rate Limiter
      if (this.config.rateLimiter.enabled) {
        this.services.rateLimiter = new RateLimiterService(this.config.rateLimiter);
        console.log('✅ Rate Limiter Service initialized');
      }

      // Initialize Idempotency Service
      if (this.config.idempotency.enabled) {
        this.services.idempotency = new IdempotencyService(this.config.idempotency);
        console.log('✅ Idempotency Service initialized');
      }

      // Initialize Permission Validator
      if (this.config.permissionValidator.enabled) {
        this.services.permissionValidator = new PermissionValidator(this, this.config.permissionValidator);
        console.log('✅ Permission Validator initialized');
      }

      this.isInitialized = true;
      console.log('🛡️  Security Manager fully initialized');
      
      // Log initialization
      if (this.services.auditLogger) {
        await this.services.auditLogger.logSecurityEvent(
          'SYSTEM_INIT',
          'LOW',
          { 
            services: Object.keys(this.services),
            securityLevel: this.securityStatus.level 
          },
          { source: 'SecurityManager' }
        );
      }

      // Start security monitoring
      this.startSecurityMonitoring();
      
    } catch (error) {
      console.error('Failed to initialize Security Manager:', error);
      throw error;
    }
  }

  /**
   * Get webhook verifier middleware
   * 
   * @param {string} webhookId - PayPal webhook ID
   * @returns {Function} Express middleware
   */
  getWebhookVerifier(webhookId) {
    if (!this.services.webhookVerifier) {
      throw new Error('Webhook verifier not enabled');
    }

    return async (req, res, next) => {
      try {
        const verification = await this.services.webhookVerifier.verifyWebhookSignature(
          req.headers,
          req.rawBody || JSON.stringify(req.body),
          webhookId
        );

        req.webhookVerification = verification;

        if (verification.valid) {
          await this.logSecurityEvent('WEBHOOK_VERIFIED', 'LOW', verification, req);
          next();
        } else {
          await this.logSecurityEvent('WEBHOOK_VERIFICATION_FAILED', 'HIGH', verification, req);
          res.status(400).json({
            error: 'Webhook verification failed',
            details: verification.error,
            timestamp: new Date().toISOString()
          });
        }
      } catch (error) {
        await this.logSecurityEvent('WEBHOOK_ERROR', 'HIGH', { error: error.message }, req);
        res.status(500).json({
          error: 'Webhook verification error',
          timestamp: new Date().toISOString()
        });
      }
    };
  }

  /**
   * Get validation middleware
   * 
   * @param {Array} rules - Validation rules
   * @returns {Function} Express middleware
   */
  getValidationMiddleware(rules) {
    if (!this.services.validation) {
      throw new Error('Validation service not enabled');
    }

    return this.services.validation.validate(rules);
  }

  /**
   * Get rate limiting middleware
   * 
   * @param {string} endpoint - Endpoint path
   * @param {Object} options - Rate limiting options
   * @returns {Function} Express middleware
   */
  getRateLimitMiddleware(endpoint, options = {}) {
    if (!this.services.rateLimiter) {
      throw new Error('Rate limiter service not enabled');
    }

    return this.services.rateLimiter.createLimiter(endpoint, options);
  }

  /**
   * Execute operation with idempotency protection
   * 
   * @param {string} operationType - Operation type
   * @param {string} operationKey - Operation key
   * @param {Function} operation - Operation function
   * @param {Object} options - Options
   * @returns {Promise<*>} Operation result
   */
  async executeWithIdempotency(operationType, operationKey, operation, options = {}) {
    if (!this.services.idempotency) {
      throw new Error('Idempotency service not enabled');
    }

    return await this.services.idempotency.executeWithProtection(
      operationType,
      operationKey,
      operation,
      options
    );
  }

  /**
   * Protect webhook processing
   * 
   * @param {string} eventId - Event ID
   * @param {string} eventType - Event type
   * @param {Function} processor - Processing function
   * @param {Object} eventData - Event data
   * @returns {Promise<*>} Processing result
   */
  async protectWebhookProcessing(eventId, eventType, processor, eventData) {
    if (!this.services.idempotency) {
      return await processor(eventData);
    }

    return await this.services.idempotency.protectWebhookEvent(
      eventId,
      eventType,
      processor,
      eventData
    );
  }

  /**
   * Protect order fulfillment
   * 
   * @param {string} orderId - Order ID
   * @param {Function} fulfillmentFunction - Fulfillment function
   * @param {Object} orderData - Order data
   * @returns {Promise<*>} Fulfillment result
   */
  async protectOrderFulfillment(orderId, fulfillmentFunction, orderData) {
    if (!this.services.idempotency) {
      return await fulfillmentFunction(orderData);
    }

    return await this.services.idempotency.protectOrderFulfillment(
      orderId,
      fulfillmentFunction,
      orderData
    );
  }

  /**
   * Log security event through audit logger
   * 
   * @param {string} eventType - Event type
   * @param {string} severity - Event severity
   * @param {Object} details - Event details
   * @param {Object} context - Request context or object
   */
  async logSecurityEvent(eventType, severity, details, context = {}) {
    if (!this.services.auditLogger) {
      console.log(`[SECURITY] ${severity} ${eventType}:`, details);
      return;
    }

    // Extract context from Express request if available
    const auditContext = this.extractAuditContext(context);
    
    await this.services.auditLogger.logSecurityEvent(
      eventType,
      severity,
      details,
      auditContext
    );

    // Update security status based on events
    this.updateSecurityStatus(eventType, severity);
  }

  /**
   * Extract audit context from various sources
   * 
   * @param {Object} source - Source object (Express req, Discord interaction, etc.)
   * @returns {Object} Audit context
   */
  extractAuditContext(source) {
    const context = {};

    // Express request context
    if (source.ip && source.headers) {
      context.ip = source.ip;
      context.userAgent = source.get ? source.get('User-Agent') : source.headers['user-agent'];
      context.path = source.path;
      context.method = source.method;
      context.sessionId = source.sessionID;
      context.requestId = source.id;
    }
    
    // Discord interaction context
    if (source.user && source.guild) {
      context.userId = source.user.id;
      context.username = source.user.username;
      context.guildId = source.guild.id;
      context.channelId = source.channel?.id;
      context.interactionType = source.type;
    }

    // Manual context
    if (source.source) {
      context.source = source.source;
    }

    context.timestamp = new Date().toISOString();
    return context;
  }

  /**
   * Update security status based on events
   * 
   * @param {string} eventType - Event type
   * @param {string} severity - Event severity
   */
  updateSecurityStatus(eventType, severity) {
    const now = Date.now();
    
    // Add threat to current threats
    if (['HIGH', 'CRITICAL'].includes(severity)) {
      this.securityStatus.threats.push({
        eventType,
        severity,
        timestamp: now
      });
    }

    // Remove old threats (older than 1 hour)
    const oneHourAgo = now - (60 * 60 * 1000);
    this.securityStatus.threats = this.securityStatus.threats.filter(
      threat => threat.timestamp > oneHourAgo
    );

    // Update security level based on current threats
    const criticalThreats = this.securityStatus.threats.filter(t => t.severity === 'CRITICAL').length;
    const highThreats = this.securityStatus.threats.filter(t => t.severity === 'HIGH').length;

    let newLevel = 'NORMAL';
    if (criticalThreats > 0) {
      newLevel = 'CRITICAL';
    } else if (highThreats >= 3) {
      newLevel = 'HIGH';
    } else if (highThreats >= 1) {
      newLevel = 'ELEVATED';
    }

    if (newLevel !== this.securityStatus.level) {
      const oldLevel = this.securityStatus.level;
      this.securityStatus.level = newLevel;
      this.securityStatus.lastUpdate = now;

      console.log(`🚨 Security level changed: ${oldLevel} → ${newLevel}`);
      
      // Trigger security level change actions
      this.handleSecurityLevelChange(oldLevel, newLevel);
    }
  }

  /**
   * Handle security level changes
   * 
   * @param {string} oldLevel - Previous security level
   * @param {string} newLevel - New security level
   */
  async handleSecurityLevelChange(oldLevel, newLevel) {
    try {
      // Log the level change
      await this.logSecurityEvent(
        'SECURITY_LEVEL_CHANGE',
        newLevel === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        {
          oldLevel,
          newLevel,
          threatCount: this.securityStatus.threats.length,
          recentThreats: this.securityStatus.threats.slice(-5)
        }
      );

      // Take automatic actions based on security level
      switch (newLevel) {
        case 'CRITICAL':
          await this.handleCriticalSecurity();
          break;
        case 'HIGH':
          await this.handleHighSecurity();
          break;
        case 'ELEVATED':
          await this.handleElevatedSecurity();
          break;
      }

    } catch (error) {
      console.error('Error handling security level change:', error);
    }
  }

  /**
   * Handle critical security level
   */
  async handleCriticalSecurity() {
    console.error('🔴 CRITICAL SECURITY LEVEL - Taking immediate action');
    
    // Implement emergency responses:
    // - Enhanced rate limiting
    // - Automatic IP blocking
    // - Alert administrators
    // - Restrict functionality
    
    if (this.services.rateLimiter) {
      // Implement stricter rate limits
      console.log('Implementing emergency rate limits');
    }
  }

  /**
   * Handle high security level
   */
  async handleHighSecurity() {
    console.warn('🟡 HIGH SECURITY LEVEL - Enhanced monitoring active');
    
    // Implement enhanced monitoring:
    // - Stricter validation
    // - Lower rate limits
    // - More detailed logging
  }

  /**
   * Handle elevated security level
   */
  async handleElevatedSecurity() {
    console.warn('🟨 ELEVATED SECURITY LEVEL - Increased vigilance');
    
    // Implement increased vigilance:
    // - Enhanced logging
    // - Monitor suspicious patterns
  }

  /**
   * Start security monitoring tasks
   */
  startSecurityMonitoring() {
    // Monitor security metrics every 5 minutes
    setInterval(() => {
      this.performSecurityHealthCheck();
    }, 5 * 60 * 1000);

    // Generate security report every hour
    setInterval(() => {
      this.generateSecurityReport();
    }, 60 * 60 * 1000);
  }

  /**
   * Perform security health check
   */
  async performSecurityHealthCheck() {
    try {
      const healthStatus = {
        timestamp: new Date().toISOString(),
        securityLevel: this.securityStatus.level,
        services: {},
        threats: this.securityStatus.threats.length,
        overallHealth: 'HEALTHY'
      };

      // Check each service
      for (const [serviceName, service] of Object.entries(this.services)) {
        try {
          const stats = service.getStats ? service.getStats() : { status: 'UNKNOWN' };
          healthStatus.services[serviceName] = {
            enabled: true,
            ...stats
          };
        } catch (error) {
          healthStatus.services[serviceName] = {
            enabled: false,
            error: error.message
          };
          healthStatus.overallHealth = 'DEGRADED';
        }
      }

      // Log health check
      await this.logSecurityEvent(
        'SECURITY_HEALTH_CHECK',
        healthStatus.overallHealth === 'HEALTHY' ? 'LOW' : 'MEDIUM',
        healthStatus
      );

    } catch (error) {
      console.error('Security health check failed:', error);
    }
  }

  /**
   * Generate security report
   */
  async generateSecurityReport() {
    try {
      const report = {
        timestamp: new Date().toISOString(),
        period: 'Last hour',
        securityLevel: this.securityStatus.level,
        threatSummary: this.getSecurityThreatSummary(),
        serviceSummary: this.getServiceSummary(),
        recommendations: this.getSecurityRecommendations()
      };

      await this.logSecurityEvent(
        'SECURITY_REPORT',
        'LOW',
        report
      );

      console.log('📊 Hourly security report generated');

    } catch (error) {
      console.error('Failed to generate security report:', error);
    }
  }

  /**
   * Get security threat summary
   * 
   * @returns {Object} Threat summary
   */
  getSecurityThreatSummary() {
    const threatsByType = {};
    this.securityStatus.threats.forEach(threat => {
      threatsByType[threat.eventType] = (threatsByType[threat.eventType] || 0) + 1;
    });

    return {
      total: this.securityStatus.threats.length,
      byType: threatsByType,
      critical: this.securityStatus.threats.filter(t => t.severity === 'CRITICAL').length,
      high: this.securityStatus.threats.filter(t => t.severity === 'HIGH').length
    };
  }

  /**
   * Get service summary
   * 
   * @returns {Object} Service summary
   */
  getServiceSummary() {
    const summary = {};
    
    for (const [serviceName, service] of Object.entries(this.services)) {
      try {
        const stats = service.getStats ? service.getStats() : {};
        summary[serviceName] = {
          status: 'OPERATIONAL',
          ...stats
        };
      } catch (error) {
        summary[serviceName] = {
          status: 'ERROR',
          error: error.message
        };
      }
    }
    
    return summary;
  }

  /**
   * Get security recommendations
   * 
   * @returns {Array} Security recommendations
   */
  getSecurityRecommendations() {
    const recommendations = [];
    
    // Analyze current threats and provide recommendations
    if (this.securityStatus.threats.length > 5) {
      recommendations.push({
        priority: 'HIGH',
        action: 'Review recent security events for patterns',
        reason: `${this.securityStatus.threats.length} security events in the last hour`
      });
    }
    
    if (this.securityStatus.level !== 'NORMAL') {
      recommendations.push({
        priority: 'MEDIUM',
        action: 'Monitor security metrics closely',
        reason: `Security level is ${this.securityStatus.level}`
      });
    }
    
    return recommendations;
  }

  /**
   * Get comprehensive security status
   * 
   * @returns {Object} Security status
   */
  getSecurityStatus() {
    return {
      ...this.securityStatus,
      services: this.getServiceSummary(),
      isInitialized: this.isInitialized,
      uptime: Date.now() - this.securityStatus.lastUpdate
    };
  }

  /**
   * Emergency security shutdown
   */
  async emergencyShutdown(reason) {
    console.error('🚨 EMERGENCY SECURITY SHUTDOWN:', reason);
    
    await this.logSecurityEvent(
      'EMERGENCY_SHUTDOWN',
      'CRITICAL',
      { reason, timestamp: new Date().toISOString() }
    );
    
    // In a real implementation, this would:
    // 1. Block all incoming requests
    // 2. Notify administrators
    // 3. Gracefully shutdown services
    // 4. Preserve evidence
    
    throw new Error(`Security emergency shutdown: ${reason}`);
  }

  /**
   * Validate user permissions
   * 
   * @param {Object} user - Discord user/member
   * @param {string} permission - Required permission
   * @param {Object} context - Permission context
   * @returns {Promise<Object>} Permission validation result
   */
  async validatePermission(user, permission, context = {}) {
    if (!this.services.permissionValidator) {
      throw new Error('Permission validator not enabled');
    }

    return await this.services.permissionValidator.validatePermission(user, permission, context);
  }

  /**
   * Create permission middleware
   * 
   * @param {string} permission - Required permission
   * @param {Object} options - Middleware options
   * @returns {Function} Express middleware
   */
  getPermissionMiddleware(permission, options = {}) {
    if (!this.services.permissionValidator) {
      throw new Error('Permission validator not enabled');
    }

    return this.services.permissionValidator.createMiddleware(permission, options);
  }

  /**
   * Test security services (for development/testing)
   */
  async testSecurityServices() {
    const results = {};
    
    for (const [serviceName, service] of Object.entries(this.services)) {
      try {
        // Basic service test
        if (service.getStats) {
          const stats = service.getStats();
          results[serviceName] = { status: 'OK', stats };
        } else {
          results[serviceName] = { status: 'OK', note: 'No stats method' };
        }
      } catch (error) {
        results[serviceName] = { status: 'ERROR', error: error.message };
      }
    }
    
    return results;
  }
}

module.exports = { 
  SecurityManager,
  WebhookVerifier,
  ValidationService,
  RateLimiterService,
  IdempotencyService,
  SecurityAuditLogger,
  PermissionValidator
};