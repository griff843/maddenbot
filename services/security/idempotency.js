const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');

/**
 * Idempotency Protection Service
 * 
 * Provides comprehensive idempotency protection to prevent duplicate processing
 * of critical operations like payments, order fulfillment, and state changes.
 * 
 * Features:
 * - Operation deduplication using unique keys
 * - Atomic state transitions with locks
 * - Retry protection with exponential backoff
 * - Race condition prevention
 * - Operation result caching
 * - Webhook event deduplication
 * - Order fulfillment protection
 * - Comprehensive audit logging
 */
class IdempotencyService {
  constructor(options = {}) {
    this.storageDir = options.storageDir || path.join(__dirname, '..', '..', 'storage', 'idempotency');
    this.activeOperations = new Map(); // In-memory active operations
    this.operationResults = new Map(); // Cached results
    this.operationLocks = new Map(); // Operation locks
    
    // Configuration
    this.config = {
      maxRetries: 3,
      baseRetryDelay: 1000, // 1 second
      maxRetryDelay: 30000, // 30 seconds
      lockTimeout: 60000, // 1 minute
      resultCacheTime: 24 * 60 * 60 * 1000, // 24 hours
      cleanupInterval: 60 * 60 * 1000, // 1 hour
      maxCacheSize: 10000,
      ...options.config
    };
    
    this.ensureStorageDirectory();
    this.startCleanupTasks();
  }

  /**
   * Ensure storage directory exists
   */
  async ensureStorageDirectory() {
    try {
      await fs.access(this.storageDir);
    } catch {
      await fs.mkdir(this.storageDir, { recursive: true });
    }
  }

  /**
   * Execute operation with idempotency protection
   * 
   * @param {string} operationType - Type of operation
   * @param {string} operationKey - Unique key for this operation
   * @param {Function} operation - Async function to execute
   * @param {Object} options - Operation options
   * @returns {Promise<Object>} Operation result
   */
  async executeWithProtection(operationType, operationKey, operation, options = {}) {
    const idempotencyKey = this.generateIdempotencyKey(operationType, operationKey);
    const startTime = Date.now();
    
    try {
      // Check if operation already completed
      const existingResult = await this.getExistingResult(idempotencyKey);
      if (existingResult) {
        console.log('Idempotency: Returning cached result', { idempotencyKey, age: Date.now() - existingResult.timestamp });
        return {
          ...existingResult.result,
          fromCache: true,
          idempotencyKey
        };
      }
      
      // Check if operation is currently in progress
      if (this.activeOperations.has(idempotencyKey)) {
        return await this.waitForActiveOperation(idempotencyKey);
      }
      
      // Acquire lock for this operation
      const lock = await this.acquireLock(idempotencyKey, options.lockTimeout);
      if (!lock.acquired) {
        throw new Error(`Failed to acquire lock for operation: ${idempotencyKey}`);
      }
      
      try {
        // Mark operation as active
        const operationPromise = this.executeWithRetry(operation, options);
        this.activeOperations.set(idempotencyKey, {
          promise: operationPromise,
          startTime,
          type: operationType
        });
        
        // Execute operation
        const result = await operationPromise;
        
        // Store result for future idempotency checks
        await this.storeResult(idempotencyKey, result, operationType);
        
        // Log successful operation
        await this.logOperation(idempotencyKey, operationType, 'SUCCESS', {
          duration: Date.now() - startTime,
          resultSize: JSON.stringify(result).length
        });
        
        return {
          ...result,
          fromCache: false,
          idempotencyKey,
          duration: Date.now() - startTime
        };
        
      } finally {
        // Clean up
        this.activeOperations.delete(idempotencyKey);
        this.releaseLock(idempotencyKey, lock);
      }
      
    } catch (error) {
      // Log failed operation
      await this.logOperation(idempotencyKey, operationType, 'FAILED', {
        duration: Date.now() - startTime,
        error: error.message
      });
      
      throw error;
    }
  }

  /**
   * Protect webhook processing from duplicate events
   * 
   * @param {string} eventId - Unique event ID
   * @param {string} eventType - Type of webhook event
   * @param {Function} processor - Event processing function
   * @param {Object} eventData - Event data
   * @returns {Promise<Object>} Processing result
   */
  async protectWebhookEvent(eventId, eventType, processor, eventData) {
    const operationKey = `webhook:${eventType}:${eventId}`;
    
    return await this.executeWithProtection(
      'WEBHOOK_EVENT',
      operationKey,
      () => processor(eventData),
      {
        maxRetries: 1, // Don't retry webhook processing
        lockTimeout: 30000 // Shorter timeout for webhooks
      }
    );
  }

  /**
   * Protect order fulfillment from duplicate processing
   * 
   * @param {string} orderId - Order ID
   * @param {Function} fulfillmentFunction - Fulfillment function
   * @param {Object} orderData - Order data
   * @returns {Promise<Object>} Fulfillment result
   */
  async protectOrderFulfillment(orderId, fulfillmentFunction, orderData) {
    const operationKey = `fulfillment:${orderId}`;
    
    return await this.executeWithProtection(
      'ORDER_FULFILLMENT',
      operationKey,
      () => fulfillmentFunction(orderData),
      {
        maxRetries: 2,
        lockTimeout: 120000 // Longer timeout for fulfillment
      }
    );
  }

  /**
   * Protect payment processing from duplicates
   * 
   * @param {string} paymentId - Payment ID
   * @param {string} transactionId - Transaction ID
   * @param {Function} paymentProcessor - Payment processing function
   * @param {Object} paymentData - Payment data
   * @returns {Promise<Object>} Payment result
   */
  async protectPaymentProcessing(paymentId, transactionId, paymentProcessor, paymentData) {
    const operationKey = `payment:${paymentId}:${transactionId}`;
    
    return await this.executeWithProtection(
      'PAYMENT_PROCESSING',
      operationKey,
      () => paymentProcessor(paymentData),
      {
        maxRetries: 3,
        lockTimeout: 90000
      }
    );
  }

  /**
   * Protect state transitions from race conditions
   * 
   * @param {string} entityType - Entity type (transaction, order, etc.)
   * @param {string} entityId - Entity ID
   * @param {string} fromState - Current state
   * @param {string} toState - Target state
   * @param {Function} transitionFunction - State transition function
   * @returns {Promise<Object>} Transition result
   */
  async protectStateTransition(entityType, entityId, fromState, toState, transitionFunction) {
    const operationKey = `state:${entityType}:${entityId}:${fromState}-${toState}`;
    
    return await this.executeWithProtection(
      'STATE_TRANSITION',
      operationKey,
      transitionFunction,
      {
        maxRetries: 1, // State transitions shouldn't be retried
        lockTimeout: 30000
      }
    );
  }

  /**
   * Generate unique idempotency key
   * 
   * @param {string} operationType - Operation type
   * @param {string} operationKey - Operation key
   * @returns {string} Idempotency key
   */
  generateIdempotencyKey(operationType, operationKey) {
    const combined = `${operationType}:${operationKey}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  /**
   * Get existing result for operation
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @returns {Promise<Object|null>} Existing result or null
   */
  async getExistingResult(idempotencyKey) {
    try {
      // Check memory cache first
      const cached = this.operationResults.get(idempotencyKey);
      if (cached && (Date.now() - cached.timestamp) < this.config.resultCacheTime) {
        return cached;
      }
      
      // Check file system
      const resultFile = path.join(this.storageDir, `${idempotencyKey}.json`);
      const data = await fs.readFile(resultFile, 'utf8');
      const stored = JSON.parse(data);
      
      // Check if result is still valid
      if ((Date.now() - stored.timestamp) < this.config.resultCacheTime) {
        // Update memory cache
        this.operationResults.set(idempotencyKey, stored);
        return stored;
      } else {
        // Remove expired result
        await fs.unlink(resultFile).catch(() => {}); // Ignore errors
        return null;
      }
      
    } catch (error) {
      // File doesn't exist or is corrupted
      return null;
    }
  }

  /**
   * Store operation result
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @param {Object} result - Operation result
   * @param {string} operationType - Operation type
   */
  async storeResult(idempotencyKey, result, operationType) {
    const resultData = {
      result,
      operationType,
      timestamp: Date.now()
    };
    
    // Store in memory cache
    this.operationResults.set(idempotencyKey, resultData);
    
    // Limit memory cache size
    if (this.operationResults.size > this.config.maxCacheSize) {
      const oldestKey = this.operationResults.keys().next().value;
      this.operationResults.delete(oldestKey);
    }
    
    // Store in file system for persistence
    try {
      const resultFile = path.join(this.storageDir, `${idempotencyKey}.json`);
      await fs.writeFile(resultFile, JSON.stringify(resultData, null, 2));
    } catch (error) {
      console.error('Failed to store idempotency result:', error);
    }
  }

  /**
   * Acquire lock for operation
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @param {number} timeout - Lock timeout
   * @returns {Promise<Object>} Lock result
   */
  async acquireLock(idempotencyKey, timeout = this.config.lockTimeout) {
    const lockId = crypto.randomUUID();
    const startTime = Date.now();
    const maxWaitTime = timeout || this.config.lockTimeout;
    
    while ((Date.now() - startTime) < maxWaitTime) {
      // Try to acquire lock
      if (!this.operationLocks.has(idempotencyKey)) {
        const lock = {
          id: lockId,
          timestamp: Date.now(),
          timeout: timeout
        };
        
        this.operationLocks.set(idempotencyKey, lock);
        
        // Set auto-release timer
        setTimeout(() => {
          const currentLock = this.operationLocks.get(idempotencyKey);
          if (currentLock && currentLock.id === lockId) {
            this.operationLocks.delete(idempotencyKey);
            console.warn('Auto-released expired lock:', { idempotencyKey, lockId });
          }
        }, timeout);
        
        return { acquired: true, lockId };
      }
      
      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    return { acquired: false, lockId: null };
  }

  /**
   * Release operation lock
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @param {Object} lock - Lock object
   */
  releaseLock(idempotencyKey, lock) {
    const currentLock = this.operationLocks.get(idempotencyKey);
    if (currentLock && currentLock.id === lock.lockId) {
      this.operationLocks.delete(idempotencyKey);
    }
  }

  /**
   * Wait for active operation to complete
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @returns {Promise<Object>} Operation result
   */
  async waitForActiveOperation(idempotencyKey) {
    const activeOp = this.activeOperations.get(idempotencyKey);
    if (!activeOp) {
      throw new Error('Operation no longer active');
    }
    
    try {
      const result = await activeOp.promise;
      return {
        ...result,
        fromCache: false,
        waitedForActive: true,
        idempotencyKey
      };
    } catch (error) {
      // If active operation failed, we can try again
      throw error;
    }
  }

  /**
   * Execute operation with retry logic
   * 
   * @param {Function} operation - Operation to execute
   * @param {Object} options - Retry options
   * @returns {Promise<*>} Operation result
   */
  async executeWithRetry(operation, options = {}) {
    const maxRetries = options.maxRetries ?? this.config.maxRetries;
    let lastError;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        
        // Don't retry certain errors
        if (this.isNonRetryableError(error)) {
          throw error;
        }
        
        // Don't retry on last attempt
        if (attempt === maxRetries) {
          throw error;
        }
        
        // Calculate delay with exponential backoff
        const delay = Math.min(
          this.config.baseRetryDelay * Math.pow(2, attempt),
          this.config.maxRetryDelay
        );
        
        console.warn(`Operation failed, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries + 1}):`, error.message);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  }

  /**
   * Check if error should not be retried
   * 
   * @param {Error} error - Error to check
   * @returns {boolean} True if non-retryable
   */
  isNonRetryableError(error) {
    const nonRetryablePatterns = [
      /validation/i,
      /permission/i,
      /unauthorized/i,
      /forbidden/i,
      /not found/i,
      /bad request/i,
      /duplicate/i,
      /already exists/i
    ];
    
    return nonRetryablePatterns.some(pattern => 
      pattern.test(error.message)
    );
  }

  /**
   * Log operation for audit purposes
   * 
   * @param {string} idempotencyKey - Idempotency key
   * @param {string} operationType - Operation type
   * @param {string} status - Operation status
   * @param {Object} metadata - Additional metadata
   */
  async logOperation(idempotencyKey, operationType, status, metadata = {}) {
    const logEntry = {
      timestamp: new Date().toISOString(),
      idempotencyKey: idempotencyKey.substring(0, 16) + '...', // Truncate for logs
      operationType,
      status,
      ...metadata
    };
    
    console.log('Idempotency operation:', logEntry);
    
    // Store audit log (optional - could integrate with existing audit system)
    try {
      const auditFile = path.join(this.storageDir, 'audit.log');
      await fs.appendFile(auditFile, JSON.stringify(logEntry) + '\n');
    } catch (error) {
      console.error('Failed to write idempotency audit log:', error);
    }
  }

  /**
   * Start cleanup tasks
   */
  startCleanupTasks() {
    // Clean up expired results
    setInterval(() => {
      this.cleanupExpiredResults();
    }, this.config.cleanupInterval);
    
    // Clean up expired locks
    setInterval(() => {
      this.cleanupExpiredLocks();
    }, 60000); // Every minute
  }

  /**
   * Clean up expired results from memory and disk
   */
  async cleanupExpiredResults() {
    const cutoffTime = Date.now() - this.config.resultCacheTime;
    
    // Clean memory cache
    for (const [key, result] of this.operationResults) {
      if (result.timestamp < cutoffTime) {
        this.operationResults.delete(key);
      }
    }
    
    // Clean file system
    try {
      const files = await fs.readdir(this.storageDir);
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'audit.log') {
          const filePath = path.join(this.storageDir, file);
          try {
            const data = await fs.readFile(filePath, 'utf8');
            const stored = JSON.parse(data);
            if (stored.timestamp < cutoffTime) {
              await fs.unlink(filePath);
            }
          } catch (error) {
            // File is corrupted, remove it
            await fs.unlink(filePath).catch(() => {});
          }
        }
      }
    } catch (error) {
      console.error('Error during idempotency cleanup:', error);
    }
  }

  /**
   * Clean up expired locks
   */
  cleanupExpiredLocks() {
    const currentTime = Date.now();
    
    for (const [key, lock] of this.operationLocks) {
      if (currentTime - lock.timestamp > lock.timeout) {
        this.operationLocks.delete(key);
        console.warn('Cleaned up expired lock:', { key, age: currentTime - lock.timestamp });
      }
    }
  }

  /**
   * Get service statistics
   * 
   * @returns {Object} Statistics
   */
  getStats() {
    return {
      activeOperations: this.activeOperations.size,
      cachedResults: this.operationResults.size,
      activeLocks: this.operationLocks.size,
      config: {
        maxRetries: this.config.maxRetries,
        lockTimeout: this.config.lockTimeout,
        resultCacheTime: this.config.resultCacheTime,
        maxCacheSize: this.config.maxCacheSize
      }
    };
  }

  /**
   * Check if operation is currently active
   * 
   * @param {string} operationType - Operation type
   * @param {string} operationKey - Operation key
   * @returns {boolean} True if active
   */
  isOperationActive(operationType, operationKey) {
    const idempotencyKey = this.generateIdempotencyKey(operationType, operationKey);
    return this.activeOperations.has(idempotencyKey);
  }

  /**
   * Clear all cached results (for testing)
   */
  async clearCache() {
    this.operationResults.clear();
    this.activeOperations.clear();
    this.operationLocks.clear();
    
    // Clear file system cache
    try {
      const files = await fs.readdir(this.storageDir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          await fs.unlink(path.join(this.storageDir, file));
        }
      }
    } catch (error) {
      console.error('Error clearing idempotency cache:', error);
    }
  }
}

module.exports = { IdempotencyService };