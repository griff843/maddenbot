const { SecurityManager } = require('../services/security');

/**
 * Security Middleware Integration
 * 
 * Provides middleware functions to integrate security services
 * with Discord.js interactions and Express routes.
 */

// Global security manager instance
let globalSecurityManager = null;

/**
 * Initialize security middleware
 */
function initializeSecurityMiddleware(config = {}) {
  globalSecurityManager = new SecurityManager({
    webhookVerifier: {
      enabled: true,
      maxEventAge: 5 * 60 * 1000,
      ...config.webhookVerifier
    },
    validation: {
      enabled: true,
      maxStringLength: 10000,
      ...config.validation
    },
    rateLimiter: {
      enabled: true,
      redis: { enabled: false },
      ...config.rateLimiter
    },
    idempotency: {
      enabled: true,
      storageDir: require('path').join(__dirname, '..', 'storage', 'idempotency'),
      ...config.idempotency
    },
    auditLogger: {
      enabled: true,
      logsDir: require('path').join(__dirname, '..', 'storage', 'security-logs'),
      ...config.auditLogger
    },
    permissionValidator: {
      enabled: true,
      cacheTimeout: 5 * 60 * 1000,
      ...config.permissionValidator
    }
  });
  
  console.log('🛡️  Security middleware initialized');
  return globalSecurityManager;
}

/**
 * Get the global security manager instance
 */
function getSecurityManager() {
  if (!globalSecurityManager) {
    console.warn('Security manager not initialized, creating default instance');
    return initializeSecurityMiddleware();
  }
  return globalSecurityManager;
}

/**
 * Discord interaction security middleware
 */
function secureDiscordInteraction(requiredPermission = null, options = {}) {
  return async function(interaction, next) {
    const securityManager = getSecurityManager();
    const startTime = Date.now();
    
    try {
      // Validate Discord interaction structure
      const validationResult = securityManager.services.validation?.validateDiscordInteraction(interaction);
      if (validationResult && !validationResult.valid) {
        await securityManager.logSecurityEvent(
          'INVALID_INTERACTION',
          'HIGH',
          { errors: validationResult.errors },
          interaction
        );
        
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: '❌ Invalid interaction data.',
            ephemeral: true
          });
        }
        return false;
      }
      
      // Rate limiting check
      const rateLimitKey = `discord:${interaction.user.id}:${interaction.commandName || interaction.customId}`;
      const rateLimitResult = await checkDiscordRateLimit(interaction.user.id, rateLimitKey);
      if (!rateLimitResult.allowed) {
        await securityManager.logSecurityEvent(
          'DISCORD_RATE_LIMIT',
          'MEDIUM',
          { reason: rateLimitResult.reason },
          interaction
        );
        
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: `⏰ Please slow down. ${rateLimitResult.reason}`,
            ephemeral: true
          });
        }
        return false;
      }
      
      // Permission validation if required
      if (requiredPermission) {
        const permissionContext = {
          guildId: interaction.guildId,
          channelId: interaction.channelId,
          member: interaction.member,
          ...options.context
        };
        
        const permissionResult = await securityManager.validatePermission(
          interaction.user,
          requiredPermission,
          permissionContext
        );
        
        if (!permissionResult.allowed) {
          await securityManager.logSecurityEvent(
            'PERMISSION_DENIED',
            'MEDIUM',
            {
              permission: requiredPermission,
              reason: permissionResult.reason,
              userRole: permissionResult.userRole
            },
            interaction
          );
          
          if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({
              content: `🔒 Access denied: ${permissionResult.reason}`,
              ephemeral: true
            });
          }
          return false;
        }
        
        // Add permission info to interaction for use by handlers
        interaction.userPermissions = permissionResult;
      }
      
      // Log successful interaction
      await securityManager.logSecurityEvent(
        'DISCORD_INTERACTION',
        'LOW',
        {
          type: interaction.type,
          commandName: interaction.commandName,
          customId: interaction.customId,
          duration: Date.now() - startTime
        },
        interaction
      );
      
      // Call next handler
      if (typeof next === 'function') {
        return await next();
      }
      return true;
      
    } catch (error) {
      console.error('Security middleware error:', error);
      
      await securityManager.logSecurityEvent(
        'SECURITY_MIDDLEWARE_ERROR',
        'HIGH',
        { error: error.message },
        interaction
      );
      
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: '❌ Security validation failed. Please try again.',
          ephemeral: true
        }).catch(() => {});
      }
      
      return false;
    }
  };
}

/**
 * Secure transaction operations
 */
function secureTransactionOperation(operation, options = {}) {
  return async function(...args) {
    const securityManager = getSecurityManager();
    const [interaction, transactionId, ...otherArgs] = args;
    
    try {
      // Get transaction for context
      const { TransactionManager } = require('../data/transaction-manager.js');
      const transactionManager = new TransactionManager();
      const transaction = transactionId ? await transactionManager.getTransactionById(transactionId) : null;
      
      // Validate transaction access
      if (transaction) {
        const permissionContext = {
          resourceType: 'transaction',
          transaction,
          member: interaction.member,
          guildId: interaction.guildId
        };
        
        const requiredPermission = options.permission || 'view_own_transactions';
        const permissionResult = await securityManager.validatePermission(
          interaction.user,
          requiredPermission,
          permissionContext
        );
        
        if (!permissionResult.allowed) {
          await securityManager.logSecurityEvent(
            'TRANSACTION_ACCESS_DENIED',
            'MEDIUM',
            {
              transactionId,
              permission: requiredPermission,
              reason: permissionResult.reason
            },
            interaction
          );
          
          if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({
              content: `🔒 Transaction access denied: ${permissionResult.reason}`,
              ephemeral: true
            });
          }
          return false;
        }
      }
      
      // Execute operation with idempotency protection
      const operationKey = `transaction:${operation}:${transactionId || 'unknown'}:${interaction.user.id}`;
      const result = await securityManager.executeWithIdempotency(
        'TRANSACTION_OPERATION',
        operationKey,
        async () => {
          // Call the original operation
          if (typeof args[args.length - 1] === 'function') {
            return await args[args.length - 1](...args.slice(0, -1));
          } else {
            // If no callback provided, return the args for manual handling
            return { args };
          }
        },
        { maxRetries: 1 } // Transaction operations shouldn't be retried automatically
      );
      
      // Log successful operation
      await securityManager.logSecurityEvent(
        'TRANSACTION_OPERATION',
        'LOW',
        {
          operation,
          transactionId,
          fromCache: result.fromCache,
          duration: result.duration
        },
        interaction
      );
      
      return result.fromCache ? result : (result.args ? result.args : result);
      
    } catch (error) {
      console.error(`Secure transaction operation error (${operation}):`, error);
      
      await securityManager.logSecurityEvent(
        'TRANSACTION_OPERATION_ERROR',
        'HIGH',
        {
          operation,
          transactionId,
          error: error.message
        },
        interaction
      );
      
      throw error;
    }
  };
}

/**
 * Secure payment operations
 */
function securePaymentOperation(operation, options = {}) {
  return async function(...args) {
    const securityManager = getSecurityManager();
    const [interaction, paymentData, ...otherArgs] = args;
    
    try {
      // Validate payment data
      if (paymentData) {
        const validationErrors = validatePaymentData(paymentData);
        if (validationErrors.length > 0) {
          await securityManager.logSecurityEvent(
            'PAYMENT_VALIDATION_FAILED',
            'HIGH',
            { operation, errors: validationErrors },
            interaction
          );
          
          if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({
              content: '❌ Invalid payment data provided.',
              ephemeral: true
            });
          }
          return false;
        }
      }
      
      // Check for permission
      const requiredPermission = options.permission || 'create_transactions';
      const permissionResult = await securityManager.validatePermission(
        interaction.user,
        requiredPermission,
        {
          resourceType: 'payment',
          member: interaction.member,
          guildId: interaction.guildId
        }
      );
      
      if (!permissionResult.allowed) {
        await securityManager.logSecurityEvent(
          'PAYMENT_ACCESS_DENIED',
          'MEDIUM',
          {
            operation,
            permission: requiredPermission,
            reason: permissionResult.reason
          },
          interaction
        );
        
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: `🔒 Payment operation denied: ${permissionResult.reason}`,
            ephemeral: true
          });
        }
        return false;
      }
      
      // Execute with idempotency protection
      const paymentId = paymentData?.id || paymentData?.transactionId || 'unknown';
      const operationKey = `payment:${operation}:${paymentId}:${interaction.user.id}`;
      
      const result = await securityManager.executeWithIdempotency(
        'PAYMENT_OPERATION',
        operationKey,
        async () => {
          if (typeof args[args.length - 1] === 'function') {
            return await args[args.length - 1](...args.slice(0, -1));
          } else {
            return { args };
          }
        },
        { maxRetries: 2 }
      );
      
      // Log successful operation
      await securityManager.logSecurityEvent(
        'PAYMENT_OPERATION',
        'LOW',
        {
          operation,
          paymentId,
          amount: paymentData?.amount,
          fromCache: result.fromCache
        },
        interaction
      );
      
      return result.fromCache ? result : (result.args ? result.args : result);
      
    } catch (error) {
      console.error(`Secure payment operation error (${operation}):`, error);
      
      await securityManager.logSecurityEvent(
        'PAYMENT_OPERATION_ERROR',
        'HIGH',
        {
          operation,
          error: error.message
        },
        interaction
      );
      
      throw error;
    }
  };
}

/**
 * Check Discord-specific rate limits
 */
async function checkDiscordRateLimit(userId, operationKey) {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxOperations = 30; // 30 operations per minute per user
  
  if (!global.discordRateLimits) {
    global.discordRateLimits = new Map();
  }
  
  const userLimits = global.discordRateLimits.get(userId) || [];
  const recentOperations = userLimits.filter(timestamp => now - timestamp < windowMs);
  
  if (recentOperations.length >= maxOperations) {
    return {
      allowed: false,
      reason: `Too many operations (${maxOperations} per minute)`
    };
  }
  
  // Update rate limit tracking
  recentOperations.push(now);
  global.discordRateLimits.set(userId, recentOperations);
  
  return { allowed: true };
}

/**
 * Validate payment data structure
 */
function validatePaymentData(paymentData) {
  const errors = [];
  
  if (!paymentData) {
    return ['Payment data is required'];
  }
  
  if (typeof paymentData !== 'object') {
    errors.push('Payment data must be an object');
  }
  
  if (paymentData.amount !== undefined) {
    if (typeof paymentData.amount !== 'number' || paymentData.amount <= 0) {
      errors.push('Amount must be a positive number');
    }
    if (paymentData.amount > 10000) {
      errors.push('Amount exceeds maximum limit');
    }
  }
  
  if (paymentData.method && typeof paymentData.method !== 'string') {
    errors.push('Payment method must be a string');
  }
  
  if (paymentData.proofUrl) {
    try {
      const url = new URL(paymentData.proofUrl);
      if (!['http:', 'https:'].includes(url.protocol)) {
        errors.push('Proof URL must use HTTP or HTTPS protocol');
      }
    } catch {
      errors.push('Invalid proof URL format');
    }
  }
  
  return errors;
}

/**
 * Commission permission middleware
 */
function requireCommissionerPermission() {
  return secureDiscordInteraction('verify_payments', {
    context: { resourceType: 'admin_panel' }
  });
}

/**
 * Admin permission middleware
 */
function requireAdminPermission() {
  return secureDiscordInteraction('system_admin', {
    context: { resourceType: 'admin_panel' }
  });
}

/**
 * Secure webhook processing
 */
function secureWebhookProcessing(processor, options = {}) {
  return async function(webhookData, headers, webhookId) {
    const securityManager = getSecurityManager();
    
    try {
      // Verify webhook signature
      const verificationResult = await securityManager.services.webhookVerifier.verifyWebhookSignature(
        headers,
        JSON.stringify(webhookData),
        webhookId
      );
      
      if (!verificationResult.valid) {
        await securityManager.logSecurityEvent(
          'WEBHOOK_VERIFICATION_FAILED',
          'HIGH',
          verificationResult,
          { source: 'webhook', webhookId }
        );
        throw new Error(`Webhook verification failed: ${verificationResult.error}`);
      }
      
      // Process with idempotency protection
      const eventId = webhookData.id || headers['paypal-event-id'] || 'unknown';
      const result = await securityManager.protectWebhookProcessing(
        eventId,
        webhookData.event_type,
        processor,
        webhookData
      );
      
      // Log successful processing
      await securityManager.logSecurityEvent(
        'WEBHOOK_PROCESSED',
        'LOW',
        {
          eventId,
          eventType: webhookData.event_type,
          fromCache: result.fromCache
        },
        { source: 'webhook', webhookId }
      );
      
      return result;
      
    } catch (error) {
      console.error('Secure webhook processing error:', error);
      
      await securityManager.logSecurityEvent(
        'WEBHOOK_PROCESSING_ERROR',
        'HIGH',
        {
          error: error.message,
          eventType: webhookData?.event_type
        },
        { source: 'webhook', webhookId }
      );
      
      throw error;
    }
  };
}

/**
 * Security status endpoint
 */
function getSecurityStatus() {
  const securityManager = getSecurityManager();
  return securityManager.getSecurityStatus();
}

/**
 * Clean up rate limit data periodically
 */
setInterval(() => {
  if (global.discordRateLimits) {
    const now = Date.now();
    const cutoff = now - (24 * 60 * 60 * 1000); // 24 hours ago
    
    for (const [userId, timestamps] of global.discordRateLimits) {
      const recentTimestamps = timestamps.filter(ts => ts > cutoff);
      if (recentTimestamps.length === 0) {
        global.discordRateLimits.delete(userId);
      } else {
        global.discordRateLimits.set(userId, recentTimestamps);
      }
    }
  }
}, 60 * 60 * 1000); // Clean up every hour

module.exports = {
  initializeSecurityMiddleware,
  getSecurityManager,
  secureDiscordInteraction,
  secureTransactionOperation,
  securePaymentOperation,
  requireCommissionerPermission,
  requireAdminPermission,
  secureWebhookProcessing,
  getSecurityStatus
};