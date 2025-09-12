const { Client, GatewayIntentBits } = require('discord.js');
const { UnifiedPaymentService } = require('./unified-payment-service');
const DiscordPaymentDashboard = require('./discord-payment-dashboard');
const WebhookAutoVerificationService = require('./webhook-auto-verification');
const config = require('../../config');

/**
 * Payment System Integration Manager - SPARC Implementation
 * 
 * Coordinates all unified payment system components:
 * - Discord bot integration and event handling
 * - Webhook endpoint management
 * - Auto-verification processing
 * - Dashboard updates and maintenance
 * - Legacy system transition management
 * 
 * @class PaymentIntegrationManager
 */

class PaymentIntegrationManager {
  constructor(discordClient) {
    this.client = discordClient;
    this.paymentService = new UnifiedPaymentService();
    this.webhookService = new WebhookAutoVerificationService();
    this.dashboard = new DiscordPaymentDashboard(discordClient);
    
    this.initialized = false;
    this.TEST_MODE = config.isTestMode();
    
    // Integration status
    this.status = {
      paymentService: false,
      discordIntegration: false,
      webhookProcessing: false,
      dashboardUpdates: false
    };
    
    this.logDebug('PaymentIntegrationManager initialized');
  }

  /**
   * Initialize all payment system integrations
   */
  async initialize() {
    if (this.initialized) {
      this.logDebug('Integration manager already initialized');
      return;
    }

    try {
      console.log('🔄 Initializing Unified Payment System Integration...');
      
      // Initialize Discord event handlers
      await this.initializeDiscordIntegration();
      this.status.discordIntegration = true;
      
      // Initialize webhook processing
      await this.initializeWebhookProcessing();
      this.status.webhookProcessing = true;
      
      // Initialize dashboard updates
      await this.initializeDashboardUpdates();
      this.status.dashboardUpdates = true;
      
      // Test payment service
      await this.validatePaymentService();
      this.status.paymentService = true;
      
      this.initialized = true;
      console.log('✅ Unified Payment System Integration initialized successfully');
      
      // Start background processes
      this.startBackgroundProcesses();
      
    } catch (error) {
      console.error('❌ Failed to initialize payment integration:', error);
      throw error;
    }
  }

  /**
   * Initialize Discord integration
   */
  async initializeDiscordIntegration() {
    this.logDebug('Initializing Discord integration...');
    
    // Handle button interactions for payment dashboard
    this.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton()) return;
      
      try {
        // Payment dashboard interactions
        if (interaction.customId.startsWith('payment_')) {
          await this.dashboard.handleStaffInteraction(interaction);
        }
        
        // Legacy shop button interactions (maintain compatibility)
        if (interaction.customId.startsWith('shop_') || 
            interaction.customId.startsWith('paypal_') ||
            interaction.customId.startsWith('manual_')) {
          await this.handleLegacyShopInteraction(interaction);
        }
        
      } catch (error) {
        console.error('Discord interaction error:', error);
        await interaction.reply({
          content: '❌ An error occurred processing your request.',
          ephemeral: true
        }).catch(() => {});
      }
    });
    
    // Handle slash command integrations
    this.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isChatInputCommand()) return;
      
      // Route payment commands to unified handler
      if (interaction.commandName === 'payment') {
        const unifiedCommands = require('../../commands/unified-payment-commands');
        await unifiedCommands.execute(interaction);
      }
    });
    
    this.logDebug('Discord integration initialized');
  }

  /**
   * Initialize webhook processing
   */
  async initializeWebhookProcessing() {
    this.logDebug('Initializing webhook processing...');
    
    // This would integrate with Express.js routes for webhook endpoints
    // For now, we'll set up the processing infrastructure
    
    // PayPal webhook processing
    this.paypalWebhookProcessor = async (req, res) => {
      try {
        const result = await this.webhookService.processPayPalWebhook(req);
        
        if (result.success) {
          // Update Discord dashboard if payment was verified
          await this.dashboard.refreshDashboards();
          
          res.status(200).json({
            success: true,
            orderId: result.orderId,
            message: 'Webhook processed successfully'
          });
        } else {
          res.status(400).json({
            success: false,
            reason: result.reason
          });
        }
      } catch (error) {
        console.error('PayPal webhook processing error:', error);
        res.status(500).json({
          success: false,
          error: 'Internal server error'
        });
      }
    };
    
    // Manual payment verification endpoint
    this.manualVerificationProcessor = async (req, res) => {
      try {
        const { transactionMemo, amount, method } = req.body;
        
        const result = await this.webhookService.autoVerifyByPaymentCode(
          transactionMemo,
          parseFloat(amount),
          method
        );
        
        if (result.success) {
          await this.dashboard.refreshDashboards();
        }
        
        res.json(result);
        
      } catch (error) {
        console.error('Manual verification processing error:', error);
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    };
    
    this.logDebug('Webhook processing initialized');
  }

  /**
   * Initialize dashboard updates
   */
  async initializeDashboardUpdates() {
    this.logDebug('Initializing dashboard updates...');
    
    // The dashboard already has auto-refresh, but we can add additional triggers
    
    // Refresh dashboard when orders are created or updated
    this.paymentService.on = this.paymentService.on || function() {}; // Fallback
    
    // Manual refresh trigger for staff commands
    this.refreshDashboard = async () => {
      try {
        await this.dashboard.refreshDashboards();
        this.logDebug('Dashboard refreshed manually');
      } catch (error) {
        console.error('Dashboard refresh error:', error);
      }
    };
    
    this.logDebug('Dashboard updates initialized');
  }

  /**
   * Validate payment service is working
   */
  async validatePaymentService() {
    this.logDebug('Validating payment service...');
    
    try {
      // Test basic functionality
      const stats = await this.paymentService.getStats();
      const orders = await this.paymentService.getOrders();
      
      this.logDebug(`Payment service validation: ${stats.total} orders, ${orders.length} loaded`);
      
      // Test webhook service
      const webhookStats = this.webhookService.getVerificationStats();
      this.logDebug(`Webhook service validation: ${webhookStats.totalVerifications} verifications processed`);
      
    } catch (error) {
      throw new Error(`Payment service validation failed: ${error.message}`);
    }
  }

  /**
   * Start background processes
   */
  startBackgroundProcesses() {
    this.logDebug('Starting background processes...');
    
    // Auto-expire old pending orders (run every hour)
    this.expirationTimer = setInterval(async () => {
      try {
        const pendingOrders = await this.paymentService.getOrdersByStatus('PENDING');
        const expiredCount = 0; // Would implement expiration logic
        
        if (expiredCount > 0) {
          this.logDebug(`Expired ${expiredCount} old orders`);
          await this.dashboard.refreshDashboards();
        }
      } catch (error) {
        console.error('Order expiration error:', error);
      }
    }, 60 * 60 * 1000); // 1 hour
    
    // Dashboard health check (run every 5 minutes)
    this.healthCheckTimer = setInterval(async () => {
      try {
        await this.performHealthCheck();
      } catch (error) {
        console.error('Health check error:', error);
      }
    }, 5 * 60 * 1000); // 5 minutes
    
    this.logDebug('Background processes started');
  }

  /**
   * Handle legacy shop interactions during transition
   */
  async handleLegacyShopInteraction(interaction) {
    try {
      // Check if this is a payment-related interaction that should use unified system
      if (interaction.customId.includes('confirm_') && !interaction.customId.includes('buy_all')) {
        // Redirect to unified payment system
        await interaction.reply({
          content: '🔄 Redirecting to new unified payment system...\n\n' +
                  'The payment system has been upgraded! Please use the new `/payment create` command for a better experience.',
          ephemeral: true
        });
        return;
      }
      
      // For other legacy interactions, maintain compatibility
      const shopCommand = require('../../commands/shop');
      if (shopCommand.handleButtonInteraction) {
        await shopCommand.handleButtonInteraction(interaction);
      }
      
    } catch (error) {
      console.error('Legacy shop interaction error:', error);
      await interaction.reply({
        content: '❌ An error occurred. Please try using the new `/payment` commands.',
        ephemeral: true
      }).catch(() => {});
    }
  }

  /**
   * Perform system health check
   */
  async performHealthCheck() {
    const health = {
      timestamp: new Date().toISOString(),
      services: {},
      overall: 'healthy'
    };
    
    try {
      // Check payment service
      const stats = await this.paymentService.getStats();
      health.services.paymentService = {
        status: 'healthy',
        totalOrders: stats.total,
        autoVerificationRate: stats.autoVerificationRate
      };
    } catch (error) {
      health.services.paymentService = {
        status: 'unhealthy',
        error: error.message
      };
      health.overall = 'degraded';
    }
    
    try {
      // Check webhook service
      const webhookStats = this.webhookService.getVerificationStats();
      health.services.webhookService = {
        status: 'healthy',
        successRate: webhookStats.successRate,
        totalVerifications: webhookStats.totalVerifications
      };
    } catch (error) {
      health.services.webhookService = {
        status: 'unhealthy',
        error: error.message
      };
      health.overall = 'degraded';
    }
    
    try {
      // Check Discord integration
      health.services.discordIntegration = {
        status: this.client.isReady() ? 'healthy' : 'unhealthy',
        guilds: this.client.guilds.cache.size
      };
    } catch (error) {
      health.services.discordIntegration = {
        status: 'unhealthy',
        error: error.message
      };
      health.overall = 'degraded';
    }
    
    // Log health status if degraded
    if (health.overall !== 'healthy') {
      console.warn('⚠️  System health check detected issues:', health);
    }
    
    return health;
  }

  /**
   * Get integration status
   */
  getStatus() {
    return {
      initialized: this.initialized,
      services: this.status,
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Graceful shutdown
   */
  async shutdown() {
    console.log('🔄 Shutting down Payment Integration Manager...');
    
    // Clear timers
    if (this.expirationTimer) clearInterval(this.expirationTimer);
    if (this.healthCheckTimer) clearInterval(this.healthCheckTimer);
    
    // Cleanup dashboard
    if (this.dashboard) {
      this.dashboard.destroy();
    }
    
    // Final dashboard refresh
    try {
      await this.dashboard.refreshDashboards();
    } catch (error) {
      console.warn('Final dashboard refresh failed:', error);
    }
    
    console.log('✅ Payment Integration Manager shutdown complete');
  }

  /**
   * Get webhook processor functions for Express integration
   */
  getWebhookProcessors() {
    return {
      paypalWebhook: this.paypalWebhookProcessor,
      manualVerification: this.manualVerificationProcessor
    };
  }

  /**
   * Manual operations for staff/admin
   */
  async manualRefreshDashboard() {
    await this.dashboard.refreshDashboards();
  }

  async manualHealthCheck() {
    return await this.performHealthCheck();
  }

  async getSystemStats() {
    const paymentStats = await this.paymentService.getStats();
    const webhookStats = this.webhookService.getVerificationStats();
    const status = this.getStatus();
    
    return {
      payment: paymentStats,
      webhook: webhookStats,
      integration: status,
      health: await this.performHealthCheck()
    };
  }

  /**
   * Debug logging
   */
  logDebug(message, data = null) {
    if (this.TEST_MODE) {
      console.log(`[PaymentIntegrationManager] ${message}`, data || '');
    }
  }
}

module.exports = PaymentIntegrationManager;