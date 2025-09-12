const { FulfillmentService, FULFILLMENT_SOURCES } = require('./fulfillment');
const { ManualPaymentService, MANUAL_PAYMENT_STATUS } = require('./manual');
const config = require('../../config');

/**
 * Background Fulfillment Processor
 * Monitors payment systems and automatically processes verified orders
 */

class FulfillmentProcessor {
  constructor() {
    this.fulfillmentService = new FulfillmentService();
    this.manualPaymentService = new ManualPaymentService();
    this.isProcessing = false;
    this.processingInterval = null;
    this.TEST_MODE = process.env.TEST_MODE === 'true';
    
    // Configuration
    this.config = {
      processingIntervalMs: 60 * 1000, // Process every 60 seconds
      maxRetries: 3,
      retryDelayMs: 30 * 1000, // 30 second delay between retries
      maxConcurrentFulfillments: 5
    };

    // Statistics
    this.stats = {
      totalProcessed: 0,
      successfulFulfillments: 0,
      failedFulfillments: 0,
      retriedFulfillments: 0,
      lastProcessedAt: null,
      uptime: Date.now()
    };
  }

  /**
   * Start the background fulfillment processor
   */
  start() {
    if (this.processingInterval) {
      console.log('Fulfillment processor is already running');
      return;
    }

    console.log('🚀 Starting fulfillment processor...');
    
    // Run initial check immediately
    this.processVerifiedOrders();

    // Set up recurring processing
    this.processingInterval = setInterval(() => {
      this.processVerifiedOrders();
    }, this.config.processingIntervalMs);

    if (this.TEST_MODE) {
      console.log(`[TEST] Fulfillment processor started with ${this.config.processingIntervalMs}ms interval`);
    }
  }

  /**
   * Stop the background fulfillment processor
   */
  stop() {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
      console.log('⏹️ Fulfillment processor stopped');
    }
  }

  /**
   * Main processing function - checks for verified orders and fulfills them
   */
  async processVerifiedOrders() {
    if (this.isProcessing) {
      if (this.TEST_MODE) {
        console.log('[TEST] Fulfillment processor already running, skipping cycle');
      }
      return;
    }

    this.isProcessing = true;
    this.stats.lastProcessedAt = new Date().toISOString();

    try {
      console.log('🔄 Processing verified orders for fulfillment...');

      // Get verified manual payment orders
      const verifiedOrders = await this.getVerifiedOrdersAwaitingFulfillment();
      
      if (verifiedOrders.length === 0) {
        if (this.TEST_MODE) {
          console.log('[TEST] No verified orders awaiting fulfillment');
        }
        return;
      }

      console.log(`📋 Found ${verifiedOrders.length} verified orders to fulfill`);

      // Process orders in batches to avoid overwhelming the system
      const batches = this.createBatches(verifiedOrders, this.config.maxConcurrentFulfillments);

      for (const batch of batches) {
        await this.processBatch(batch);
      }

      console.log(`✅ Completed processing cycle - processed ${verifiedOrders.length} orders`);

    } catch (error) {
      console.error('❌ Error in fulfillment processor:', error);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Get verified orders that are awaiting fulfillment
   * @returns {Array} Orders ready for fulfillment
   */
  async getVerifiedOrdersAwaitingFulfillment() {
    try {
      // Get verified manual payment orders
      const verifiedManualOrders = await this.manualPaymentService.getOrdersByStatus(MANUAL_PAYMENT_STATUS.VERIFIED);
      
      // Filter out already fulfilled orders
      const awaitingFulfillment = verifiedManualOrders.filter(order => !order.fulfilledAt);

      // TODO: Add PayPal and other payment sources here
      // const verifiedPayPalOrders = await this.paypalService.getCompletedOrders();
      // const allOrders = [...awaitingFulfillment, ...verifiedPayPalOrders];

      return awaitingFulfillment;

    } catch (error) {
      console.error('Error getting verified orders:', error);
      return [];
    }
  }

  /**
   * Process a batch of orders concurrently
   * @param {Array} orders - Batch of orders to process
   */
  async processBatch(orders) {
    const promises = orders.map(order => this.processSingleOrder(order));
    const results = await Promise.allSettled(promises);

    // Log batch results
    const successful = results.filter(r => r.status === 'fulfilled' && r.value.success).length;
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success)).length;

    console.log(`📊 Batch complete: ${successful} successful, ${failed} failed`);
    
    this.stats.totalProcessed += orders.length;
    this.stats.successfulFulfillments += successful;
    this.stats.failedFulfillments += failed;
  }

  /**
   * Process a single order with retry logic
   * @param {Object} order - Order to process
   * @returns {Object} Processing result
   */
  async processSingleOrder(order) {
    let lastError = null;
    
    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        if (this.TEST_MODE) {
          console.log(`[TEST] Processing order ${order.id} (attempt ${attempt})`);
        }

        const result = await this.fulfillmentService.fulfillPaidOrder(order, FULFILLMENT_SOURCES.MANUAL);
        
        if (result.success) {
          console.log(`✅ Successfully fulfilled order ${order.id} (${order.itemKey} for ${order.teamId})`);
          return result;
        } else {
          lastError = new Error(result.error || 'Fulfillment failed');
          
          if (this.shouldRetry(result.error, attempt)) {
            console.log(`⚠️ Fulfillment failed for ${order.id}, attempt ${attempt}/${this.config.maxRetries}: ${result.error}`);
            
            if (attempt < this.config.maxRetries) {
              await this.delay(this.config.retryDelayMs);
              this.stats.retriedFulfillments++;
              continue;
            }
          } else {
            // Non-retryable error
            break;
          }
        }
      } catch (error) {
        lastError = error;
        
        if (this.shouldRetry(error.message, attempt)) {
          console.log(`⚠️ Error fulfilling ${order.id}, attempt ${attempt}/${this.config.maxRetries}: ${error.message}`);
          
          if (attempt < this.config.maxRetries) {
            await this.delay(this.config.retryDelayMs);
            this.stats.retriedFulfillments++;
            continue;
          }
        } else {
          // Non-retryable error
          break;
        }
      }
    }

    // All attempts failed
    console.error(`❌ Failed to fulfill order ${order.id} after ${this.config.maxRetries} attempts: ${lastError?.message}`);
    
    // Log the persistent failure for admin attention
    await this.logPersistentFailure(order, lastError);
    
    return { success: false, error: lastError?.message, order };
  }

  /**
   * Determine if an error should be retried
   * @param {string} errorMessage - Error message
   * @param {number} attempt - Current attempt number
   * @returns {boolean} Whether to retry
   */
  shouldRetry(errorMessage, attempt) {
    if (attempt >= this.config.maxRetries) {
      return false;
    }

    // Non-retryable errors
    const nonRetryablePatterns = [
      'already fulfilled',
      'does not own team',
      'Item not found',
      'No remaining allowance',
      'Invalid order data'
    ];

    const isNonRetryable = nonRetryablePatterns.some(pattern => 
      errorMessage && errorMessage.includes(pattern)
    );

    return !isNonRetryable;
  }

  /**
   * Log persistent failure for admin attention
   * @param {Object} order - Failed order
   * @param {Error} error - Last error encountered
   */
  async logPersistentFailure(order, error) {
    try {
      // This could post to a dedicated admin channel
      const client = require('../../index');
      const guild = await client.guilds.fetch(config.env.GUILD_ID);
      
      // Try to find an admin/dev channel
      const devChannelId = config.getChannel('DEV_SHOP_CHANNEL_ID'); // Reuse dev shop channel for now
      if (devChannelId) {
        const channel = guild.channels.cache.get(devChannelId);
        if (channel) {
          const { EmbedBuilder } = require('discord.js');
          
          const embed = new EmbedBuilder()
            .setTitle('🚨 Fulfillment Failure Alert')
            .setDescription(`Order fulfillment failed after ${this.config.maxRetries} attempts`)
            .setColor(0xff0000)
            .addFields([
              { name: 'Order ID', value: order.id, inline: true },
              { name: 'User', value: `<@${order.userId}>`, inline: true },
              { name: 'Item', value: order.itemKey, inline: true },
              { name: 'Amount', value: `$${order.amount}`, inline: true },
              { name: 'Team', value: order.teamId, inline: true },
              { name: 'Error', value: error?.message || 'Unknown error', inline: false }
            ])
            .setTimestamp()
            .setFooter({ text: 'Manual intervention required' });

          const commissionerRoleId = config.getCommissionerRoleId();
          const content = commissionerRoleId ? `<@&${commissionerRoleId}>` : null;

          await channel.send({ content, embeds: [embed] });
        }
      }
    } catch (notificationError) {
      console.error('Failed to send persistent failure notification:', notificationError);
    }
  }

  /**
   * Create batches from array
   * @param {Array} array - Array to batch
   * @param {number} batchSize - Size of each batch
   * @returns {Array} Array of batches
   */
  createBatches(array, batchSize) {
    const batches = [];
    for (let i = 0; i < array.length; i += batchSize) {
      batches.push(array.slice(i, i + batchSize));
    }
    return batches;
  }

  /**
   * Delay helper
   * @param {number} ms - Milliseconds to delay
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get processor statistics
   * @returns {Object} Processor statistics
   */
  getStats() {
    return {
      ...this.stats,
      isRunning: !!this.processingInterval,
      isCurrentlyProcessing: this.isProcessing,
      uptimeMs: Date.now() - this.stats.uptime,
      uptimeHours: Math.round((Date.now() - this.stats.uptime) / (1000 * 60 * 60) * 10) / 10,
      config: this.config
    };
  }

  /**
   * Update processor configuration
   * @param {Object} newConfig - New configuration values
   */
  updateConfig(newConfig) {
    const oldConfig = { ...this.config };
    this.config = { ...this.config, ...newConfig };
    
    console.log('⚙️ Fulfillment processor configuration updated:', {
      old: oldConfig,
      new: this.config
    });

    // If interval changed and processor is running, restart it
    if (newConfig.processingIntervalMs && this.processingInterval) {
      console.log('🔄 Restarting processor with new interval');
      this.stop();
      this.start();
    }
  }

  /**
   * Reset statistics
   */
  resetStats() {
    this.stats = {
      totalProcessed: 0,
      successfulFulfillments: 0,
      failedFulfillments: 0,
      retriedFulfillments: 0,
      lastProcessedAt: null,
      uptime: Date.now()
    };
    console.log('📊 Fulfillment processor statistics reset');
  }

  /**
   * Health check - verify processor is working correctly
   * @returns {Object} Health check result
   */
  async healthCheck() {
    const stats = this.getStats();
    const issues = [];

    // Check if processor is running
    if (!stats.isRunning) {
      issues.push('Processor is not running');
    }

    // Check if stuck processing
    if (stats.isCurrentlyProcessing && stats.lastProcessedAt) {
      const lastProcessTime = new Date(stats.lastProcessedAt);
      const timeSinceLastProcess = Date.now() - lastProcessTime.getTime();
      const maxProcessingTime = this.config.processingIntervalMs * 2; // Allow 2 intervals

      if (timeSinceLastProcess > maxProcessingTime) {
        issues.push(`Processing appears stuck (${Math.round(timeSinceLastProcess / 1000)}s)`);
      }
    }

    // Check success rate
    if (stats.totalProcessed > 0) {
      const successRate = stats.successfulFulfillments / stats.totalProcessed;
      if (successRate < 0.8) { // Less than 80% success rate
        issues.push(`Low success rate: ${Math.round(successRate * 100)}%`);
      }
    }

    return {
      healthy: issues.length === 0,
      issues,
      stats,
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Manual trigger for processing (for testing or emergency situations)
   */
  async triggerProcessing() {
    console.log('🔧 Manual processing trigger activated');
    await this.processVerifiedOrders();
  }
}

module.exports = {
  FulfillmentProcessor
};