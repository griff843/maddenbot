const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

/**
 * Security Audit Logger Service
 * 
 * Provides comprehensive security event logging and audit trails for all
 * security-related operations and potential threats.
 * 
 * Features:
 * - Structured security event logging
 * - Threat detection and correlation
 * - Audit trail preservation
 * - Log integrity verification
 * - Automated threat alerting
 * - Compliance reporting
 * - Log rotation and archival
 * - Real-time security monitoring
 */
class SecurityAuditLogger {
  constructor(options = {}) {
    this.logsDir = options.logsDir || path.join(__dirname, '..', '..', 'storage', 'security-logs');
    this.maxLogSize = options.maxLogSize || 10 * 1024 * 1024; // 10MB
    this.maxLogFiles = options.maxLogFiles || 30; // Keep 30 days
    this.alertThreshold = options.alertThreshold || 10; // Alert after 10 security events
    
    // Security event counters
    this.eventCounters = new Map();
    this.suspiciousActivity = new Map();
    this.alertedIPs = new Set();
    
    // Log integrity
    this.logHashes = new Map();
    
    this.ensureLogsDirectory();
    this.startRotationTask();
  }

  /**
   * Ensure logs directory exists
   */
  async ensureLogsDirectory() {
    try {
      await fs.access(this.logsDir);
    } catch {
      await fs.mkdir(this.logsDir, { recursive: true });
    }
  }

  /**
   * Log security event
   * 
   * @param {string} eventType - Type of security event
   * @param {string} severity - Event severity (LOW, MEDIUM, HIGH, CRITICAL)
   * @param {Object} details - Event details
   * @param {Object} context - Request context
   */
  async logSecurityEvent(eventType, severity, details, context = {}) {
    const timestamp = new Date().toISOString();
    const eventId = crypto.randomUUID();
    
    const logEntry = {
      eventId,
      timestamp,
      eventType,
      severity,
      details,
      context: this.sanitizeContext(context),
      source: 'madden-bot-security',
      version: '1.0.0'
    };
    
    // Write to appropriate log file
    await this.writeToLog(eventType, logEntry);
    
    // Update security counters
    this.updateSecurityCounters(eventType, severity, context.ip);
    
    // Check for suspicious patterns
    await this.checkSuspiciousPatterns(eventType, context.ip, timestamp);
    
    // Send alerts for high-severity events
    if (['HIGH', 'CRITICAL'].includes(severity)) {
      await this.sendSecurityAlert(logEntry);
    }
    
    console.log(`[SECURITY] ${severity} ${eventType}:`, {
      eventId: eventId.substring(0, 8),
      ip: context.ip,
      userAgent: context.userAgent?.substring(0, 50)
    });
  }

  /**
   * Log authentication events
   * 
   * @param {string} action - Authentication action
   * @param {Object} user - User information
   * @param {Object} context - Request context
   * @param {boolean} success - Whether authentication succeeded
   */
  async logAuthEvent(action, user, context, success) {
    const severity = success ? 'LOW' : 'MEDIUM';
    const details = {
      action,
      userId: user?.id,
      username: user?.username,
      success,
      reason: context.reason || null,
      method: context.method || 'unknown'
    };
    
    await this.logSecurityEvent('AUTHENTICATION', severity, details, context);
  }

  /**
   * Log authorization events
   * 
   * @param {string} action - Authorization action
   * @param {Object} user - User information
   * @param {string} resource - Protected resource
   * @param {Object} context - Request context
   * @param {boolean} granted - Whether access was granted
   */
  async logAuthzEvent(action, user, resource, context, granted) {
    const severity = granted ? 'LOW' : 'MEDIUM';
    const details = {
      action,
      userId: user?.id,
      username: user?.username,
      resource,
      granted,
      requiredRole: context.requiredRole,
      userRole: context.userRole,
      reason: context.reason
    };
    
    await this.logSecurityEvent('AUTHORIZATION', severity, details, context);
  }

  /**
   * Log payment security events
   * 
   * @param {string} action - Payment action
   * @param {Object} payment - Payment information
   * @param {Object} context - Request context
   * @param {string} status - Event status
   */
  async logPaymentEvent(action, payment, context, status) {
    let severity = 'LOW';
    
    // Determine severity based on action and status
    if (action === 'FRAUD_DETECTED' || status === 'SUSPICIOUS') {
      severity = 'HIGH';
    } else if (action === 'PAYMENT_FAILED' || status === 'FAILED') {
      severity = 'MEDIUM';
    }
    
    const details = {
      action,
      paymentId: payment?.id,
      transactionId: payment?.transactionId,
      amount: payment?.amount,
      currency: payment?.currency,
      method: payment?.method,
      status,
      reason: context.reason,
      fraudScore: context.fraudScore
    };
    
    await this.logSecurityEvent('PAYMENT_SECURITY', severity, details, context);
  }

  /**
   * Log webhook security events
   * 
   * @param {string} action - Webhook action
   * @param {Object} webhook - Webhook information
   * @param {Object} context - Request context
   * @param {boolean} verified - Whether webhook was verified
   */
  async logWebhookEvent(action, webhook, context, verified) {
    const severity = verified ? 'LOW' : 'HIGH';
    const details = {
      action,
      eventId: webhook?.eventId,
      eventType: webhook?.eventType,
      source: webhook?.source,
      verified,
      verificationMethod: context.verificationMethod,
      signatureValid: context.signatureValid,
      timestampValid: context.timestampValid,
      reason: context.reason
    };
    
    await this.logSecurityEvent('WEBHOOK_SECURITY', severity, details, context);
  }

  /**
   * Log rate limiting events
   * 
   * @param {string} endpoint - Endpoint that was rate limited
   * @param {Object} limits - Rate limit information
   * @param {Object} context - Request context
   */
  async logRateLimitEvent(endpoint, limits, context) {
    const details = {
      endpoint,
      limit: limits.max,
      windowMs: limits.windowMs,
      requestCount: limits.current,
      exceeded: limits.exceeded,
      retryAfter: limits.retryAfter,
      userTrustLevel: context.userTrustLevel
    };
    
    await this.logSecurityEvent('RATE_LIMIT', 'MEDIUM', details, context);
  }

  /**
   * Log validation failures
   * 
   * @param {string} validationType - Type of validation
   * @param {Array} errors - Validation errors
   * @param {Object} context - Request context
   */
  async logValidationEvent(validationType, errors, context) {
    // Check for potential attack patterns in validation failures
    const severity = this.analyzeValidationSeverity(errors);
    
    const details = {
      validationType,
      errorCount: errors.length,
      errors: errors.slice(0, 10), // Limit to first 10 errors
      potentialAttack: this.detectValidationAttacks(errors),
      inputSizes: this.analyzeInputSizes(errors)
    };
    
    await this.logSecurityEvent('VALIDATION_FAILURE', severity, details, context);
  }

  /**
   * Log access attempts to protected resources
   * 
   * @param {string} resource - Protected resource
   * @param {string} action - Action attempted
   * @param {Object} user - User information
   * @param {Object} context - Request context
   * @param {boolean} allowed - Whether access was allowed
   */
  async logAccessEvent(resource, action, user, context, allowed) {
    const severity = allowed ? 'LOW' : 'MEDIUM';
    const details = {
      resource,
      action,
      userId: user?.id,
      username: user?.username,
      allowed,
      reason: context.reason,
      requiredPermissions: context.requiredPermissions,
      userPermissions: context.userPermissions
    };
    
    await this.logSecurityEvent('ACCESS_CONTROL', severity, details, context);
  }

  /**
   * Log data export/access events
   * 
   * @param {string} dataType - Type of data accessed
   * @param {Object} user - User who accessed data
   * @param {Object} context - Request context
   * @param {number} recordCount - Number of records accessed
   */
  async logDataAccessEvent(dataType, user, context, recordCount) {
    let severity = 'LOW';
    
    // High record count or sensitive data warrants higher severity
    if (recordCount > 1000 || ['payment', 'user', 'personal'].includes(dataType)) {
      severity = 'MEDIUM';
    }
    
    const details = {
      dataType,
      userId: user?.id,
      username: user?.username,
      recordCount,
      exportFormat: context.exportFormat,
      filters: context.filters,
      purpose: context.purpose
    };
    
    await this.logSecurityEvent('DATA_ACCESS', severity, details, context);
  }

  /**
   * Log system configuration changes
   * 
   * @param {string} configType - Type of configuration changed
   * @param {Object} changes - Configuration changes
   * @param {Object} user - User who made changes
   * @param {Object} context - Request context
   */
  async logConfigChangeEvent(configType, changes, user, context) {
    const details = {
      configType,
      changesCount: Object.keys(changes).length,
      changes: this.sanitizeConfigChanges(changes),
      userId: user?.id,
      username: user?.username,
      reason: context.reason
    };
    
    await this.logSecurityEvent('CONFIG_CHANGE', 'MEDIUM', details, context);
  }

  /**
   * Write log entry to appropriate file
   * 
   * @param {string} eventType - Event type
   * @param {Object} logEntry - Log entry
   */
  async writeToLog(eventType, logEntry) {
    const date = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    const filename = `security-${eventType.toLowerCase()}-${date}.log`;
    const filepath = path.join(this.logsDir, filename);
    
    const logLine = JSON.stringify(logEntry) + '\n';
    
    try {
      await fs.appendFile(filepath, logLine);
      
      // Update file hash for integrity
      await this.updateFileHash(filepath);
      
    } catch (error) {
      console.error('Failed to write security log:', error);
      
      // Fallback to console logging
      console.error('[SECURITY LOG FAILURE]', logEntry);
    }
  }

  /**
   * Update file hash for integrity verification
   * 
   * @param {string} filepath - Path to log file
   */
  async updateFileHash(filepath) {
    try {
      const content = await fs.readFile(filepath);
      const hash = crypto.createHash('sha256').update(content).digest('hex');
      this.logHashes.set(filepath, hash);
    } catch (error) {
      console.error('Failed to update log file hash:', error);
    }
  }

  /**
   * Verify log file integrity
   * 
   * @param {string} filepath - Path to log file
   * @returns {Promise<boolean>} True if integrity is intact
   */
  async verifyLogIntegrity(filepath) {
    try {
      const content = await fs.readFile(filepath);
      const currentHash = crypto.createHash('sha256').update(content).digest('hex');
      const expectedHash = this.logHashes.get(filepath);
      
      return currentHash === expectedHash;
    } catch (error) {
      console.error('Failed to verify log file integrity:', error);
      return false;
    }
  }

  /**
   * Sanitize context data for logging
   * 
   * @param {Object} context - Request context
   * @returns {Object} Sanitized context
   */
  sanitizeContext(context) {
    const sanitized = {
      ip: context.ip,
      userAgent: context.userAgent?.substring(0, 200),
      path: context.path,
      method: context.method,
      timestamp: context.timestamp || new Date().toISOString(),
      sessionId: context.sessionId?.substring(0, 16) + '...', // Partial session ID
      requestId: context.requestId,
      userId: context.userId
    };
    
    // Remove sensitive data
    const sensitive = ['password', 'token', 'key', 'secret', 'auth'];
    Object.keys(context).forEach(key => {
      if (!sensitive.some(s => key.toLowerCase().includes(s))) {
        sanitized[key] = context[key];
      }
    });
    
    return sanitized;
  }

  /**
   * Update security event counters
   * 
   * @param {string} eventType - Event type
   * @param {string} severity - Event severity
   * @param {string} ip - IP address
   */
  updateSecurityCounters(eventType, severity, ip) {
    if (!ip) return;
    
    // Update per-IP counters
    const ipKey = `ip:${ip}`;
    if (!this.eventCounters.has(ipKey)) {
      this.eventCounters.set(ipKey, {
        total: 0,
        byType: {},
        bySeverity: {},
        lastEvent: Date.now()
      });
    }
    
    const ipStats = this.eventCounters.get(ipKey);
    ipStats.total++;
    ipStats.byType[eventType] = (ipStats.byType[eventType] || 0) + 1;
    ipStats.bySeverity[severity] = (ipStats.bySeverity[severity] || 0) + 1;
    ipStats.lastEvent = Date.now();
    
    // Update global counters
    const globalKey = 'global';
    if (!this.eventCounters.has(globalKey)) {
      this.eventCounters.set(globalKey, {
        total: 0,
        byType: {},
        bySeverity: {},
        uniqueIPs: new Set()
      });
    }
    
    const globalStats = this.eventCounters.get(globalKey);
    globalStats.total++;
    globalStats.byType[eventType] = (globalStats.byType[eventType] || 0) + 1;
    globalStats.bySeverity[severity] = (globalStats.bySeverity[severity] || 0) + 1;
    globalStats.uniqueIPs.add(ip);
  }

  /**
   * Check for suspicious activity patterns
   * 
   * @param {string} eventType - Event type
   * @param {string} ip - IP address
   * @param {string} timestamp - Event timestamp
   */
  async checkSuspiciousPatterns(eventType, ip, timestamp) {
    if (!ip) return;
    
    const ipStats = this.eventCounters.get(`ip:${ip}`);
    if (!ipStats) return;
    
    const now = Date.now();
    const fiveMinutesAgo = now - (5 * 60 * 1000);
    
    // Check for rapid-fire events
    if (ipStats.lastEvent > fiveMinutesAgo && ipStats.total > this.alertThreshold) {
      await this.flagSuspiciousActivity(ip, 'RAPID_EVENTS', {
        eventCount: ipStats.total,
        timeWindow: '5 minutes',
        eventTypes: Object.keys(ipStats.byType)
      });
    }
    
    // Check for high-severity events
    const criticalCount = ipStats.bySeverity.CRITICAL || 0;
    const highCount = ipStats.bySeverity.HIGH || 0;
    
    if (criticalCount > 3 || highCount > 5) {
      await this.flagSuspiciousActivity(ip, 'HIGH_SEVERITY_EVENTS', {
        critical: criticalCount,
        high: highCount,
        pattern: 'Multiple high-severity security events'
      });
    }
    
    // Check for specific attack patterns
    if (this.detectAttackPattern(ipStats)) {
      await this.flagSuspiciousActivity(ip, 'ATTACK_PATTERN', {
        pattern: this.getAttackPatternDescription(ipStats),
        eventTypes: Object.keys(ipStats.byType)
      });
    }
  }

  /**
   * Flag suspicious activity
   * 
   * @param {string} ip - IP address
   * @param {string} reason - Reason for flagging
   * @param {Object} details - Additional details
   */
  async flagSuspiciousActivity(ip, reason, details) {
    if (this.alertedIPs.has(ip)) return; // Already alerted for this IP
    
    this.suspiciousActivity.set(ip, {
      reason,
      details,
      timestamp: Date.now(),
      alertSent: true
    });
    
    this.alertedIPs.add(ip);
    
    // Send security alert
    await this.sendSecurityAlert({
      eventType: 'SUSPICIOUS_ACTIVITY',
      severity: 'HIGH',
      details: {
        ip,
        reason,
        ...details
      },
      timestamp: new Date().toISOString()
    });
    
    // Auto-remove from alerted set after 1 hour
    setTimeout(() => {
      this.alertedIPs.delete(ip);
    }, 60 * 60 * 1000);
  }

  /**
   * Send security alert
   * 
   * @param {Object} event - Security event
   */
  async sendSecurityAlert(event) {
    // Log the alert
    console.error('[SECURITY ALERT]', {
      eventType: event.eventType,
      severity: event.severity,
      ip: event.details?.ip || event.context?.ip,
      timestamp: event.timestamp
    });
    
    // In a production system, you would integrate with:
    // - Email alerts
    // - Slack/Discord notifications
    // - SIEM systems
    // - Security monitoring services
    
    // For now, write to a special alerts log
    const alertsFile = path.join(this.logsDir, 'security-alerts.log');
    const alertEntry = {
      ...event,
      alertTimestamp: new Date().toISOString(),
      alertId: crypto.randomUUID()
    };
    
    try {
      await fs.appendFile(alertsFile, JSON.stringify(alertEntry) + '\n');
    } catch (error) {
      console.error('Failed to write security alert:', error);
    }
  }

  /**
   * Analyze validation errors to determine severity
   * 
   * @param {Array} errors - Validation errors
   * @returns {string} Severity level
   */
  analyzeValidationSeverity(errors) {
    const attackPatterns = [
      /script/i,
      /javascript/i,
      /eval\(/i,
      /document\./i,
      /window\./i,
      /<.*>/,
      /\'\s*or\s*\'/i,
      /\"\s*or\s*\"/i,
      /union\s+select/i,
      /drop\s+table/i
    ];
    
    for (const error of errors) {
      const value = String(error.value || '');
      if (attackPatterns.some(pattern => pattern.test(value))) {
        return 'HIGH';
      }
    }
    
    // Many errors or very large inputs
    if (errors.length > 10 || errors.some(e => String(e.value || '').length > 10000)) {
      return 'MEDIUM';
    }
    
    return 'LOW';
  }

  /**
   * Detect validation attacks
   * 
   * @param {Array} errors - Validation errors
   * @returns {boolean} True if potential attack detected
   */
  detectValidationAttacks(errors) {
    return this.analyzeValidationSeverity(errors) === 'HIGH';
  }

  /**
   * Analyze input sizes from validation errors
   * 
   * @param {Array} errors - Validation errors
   * @returns {Object} Input size analysis
   */
  analyzeInputSizes(errors) {
    const sizes = errors.map(e => String(e.value || '').length);
    return {
      max: Math.max(...sizes, 0),
      min: Math.min(...sizes, 0),
      average: sizes.length > 0 ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0,
      count: sizes.length
    };
  }

  /**
   * Detect attack patterns from event statistics
   * 
   * @param {Object} stats - Event statistics
   * @returns {boolean} True if attack pattern detected
   */
  detectAttackPattern(stats) {
    // Look for patterns indicating attacks
    const authFailures = stats.byType.AUTHENTICATION || 0;
    const validationFailures = stats.byType.VALIDATION_FAILURE || 0;
    const rateLimitHits = stats.byType.RATE_LIMIT || 0;
    
    // Brute force pattern
    if (authFailures > 10) return true;
    
    // Input validation attack pattern
    if (validationFailures > 20) return true;
    
    // Rate limit abuse pattern
    if (rateLimitHits > 5) return true;
    
    return false;
  }

  /**
   * Get attack pattern description
   * 
   * @param {Object} stats - Event statistics
   * @returns {string} Attack pattern description
   */
  getAttackPatternDescription(stats) {
    const patterns = [];
    
    if ((stats.byType.AUTHENTICATION || 0) > 10) {
      patterns.push('Brute force authentication');
    }
    
    if ((stats.byType.VALIDATION_FAILURE || 0) > 20) {
      patterns.push('Input validation attacks');
    }
    
    if ((stats.byType.RATE_LIMIT || 0) > 5) {
      patterns.push('Rate limit abuse');
    }
    
    return patterns.join(', ') || 'Unknown attack pattern';
  }

  /**
   * Sanitize configuration changes for logging
   * 
   * @param {Object} changes - Configuration changes
   * @returns {Object} Sanitized changes
   */
  sanitizeConfigChanges(changes) {
    const sanitized = {};
    const sensitive = ['password', 'token', 'key', 'secret'];
    
    Object.entries(changes).forEach(([key, value]) => {
      if (sensitive.some(s => key.toLowerCase().includes(s))) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = value;
      }
    });
    
    return sanitized;
  }

  /**
   * Start log rotation task
   */
  startRotationTask() {
    // Rotate logs daily at midnight
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const msUntilMidnight = tomorrow.getTime() - now.getTime();
    
    setTimeout(() => {
      this.rotateLogs();
      // Then rotate daily
      setInterval(() => this.rotateLogs(), 24 * 60 * 60 * 1000);
    }, msUntilMidnight);
  }

  /**
   * Rotate and archive old logs
   */
  async rotateLogs() {
    try {
      const files = await fs.readdir(this.logsDir);
      const logFiles = files.filter(f => f.endsWith('.log') && f !== 'security-alerts.log');
      
      // Sort by date (newest first)
      logFiles.sort().reverse();
      
      // Archive old files
      if (logFiles.length > this.maxLogFiles) {
        const filesToArchive = logFiles.slice(this.maxLogFiles);
        
        for (const file of filesToArchive) {
          const filepath = path.join(this.logsDir, file);
          const archivePath = path.join(this.logsDir, 'archived', file + '.gz');
          
          // In a real implementation, you would compress and archive
          // For now, just move to archived directory
          await fs.mkdir(path.join(this.logsDir, 'archived'), { recursive: true });
          await fs.rename(filepath, archivePath);
        }
      }
      
      console.log('Security logs rotated:', { total: logFiles.length, archived: Math.max(0, logFiles.length - this.maxLogFiles) });
      
    } catch (error) {
      console.error('Failed to rotate security logs:', error);
    }
  }

  /**
   * Get security statistics
   * 
   * @returns {Object} Security statistics
   */
  getSecurityStats() {
    const globalStats = this.eventCounters.get('global') || {
      total: 0,
      byType: {},
      bySeverity: {},
      uniqueIPs: new Set()
    };
    
    return {
      totalEvents: globalStats.total,
      eventsByType: globalStats.byType,
      eventsBySeverity: globalStats.bySeverity,
      uniqueIPs: globalStats.uniqueIPs.size,
      suspiciousIPs: this.suspiciousActivity.size,
      alertedIPs: this.alertedIPs.size,
      logFiles: this.logHashes.size
    };
  }

  /**
   * Get suspicious activity report
   * 
   * @returns {Array} Suspicious activity entries
   */
  getSuspiciousActivityReport() {
    return Array.from(this.suspiciousActivity.entries()).map(([ip, activity]) => ({
      ip,
      ...activity,
      age: Date.now() - activity.timestamp
    }));
  }

  /**
   * Clear security counters (for testing/maintenance)
   */
  clearCounters() {
    this.eventCounters.clear();
    this.suspiciousActivity.clear();
    this.alertedIPs.clear();
  }
}

module.exports = { SecurityAuditLogger };