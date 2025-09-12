const { UnifiedPaymentService, ORDER_STATUS, ORDER_TYPE, PAYMENT_METHOD } = require('./payments/unified-payment-service');
const { DiscordPaymentDashboard } = require('./payments/discord-payment-dashboard');
const { DevShopService } = require('../data/devshop');
const teamService = require('./teams');
const walletService = require('./wallet');
const { loadData, saveData } = require('./storage');
const { ShopEmbeds } = require('../utils/shop-embeds');
const config = require('../config');

/**
 * Unified Payment Integration Service - Bridge between legacy and new systems
 * 
 * This service provides a seamless integration layer that:
 * - Maintains backward compatibility with existing commands
 * - Integrates new unified payment workflows
 * - Handles data migration between legacy and unified storage
 * - Provides consistent API for shop and team payment operations
 */

class UnifiedPaymentIntegration {
  constructor(discordClient = null) {
    this.client = discordClient;
    this.paymentService = new UnifiedPaymentService();
    this.dashboard = discordClient ? new DiscordPaymentDashboard(discordClient) : null;
    this.devShop = new DevShopService();
    
    // Legacy compatibility flags
    this.legacyMode = false;
    this.migrationComplete = false;
    
    console.log('🔄 UnifiedPaymentIntegration initialized');
  }

  /**
   * Initialize the integration service
   */
  async initialize() {
    try {
      // Setup Discord dashboard if client is available
      if (this.dashboard) {
        await this.setupDashboardIntegration();
      }
      
      // Check migration status
      await this.checkMigrationStatus();
      
      console.log('✅ UnifiedPaymentIntegration ready');
      
    } catch (error) {
      console.error('❌ UnifiedPaymentIntegration initialization failed:', error);
      throw error;
    }
  }

  /**
   * Setup Discord dashboard integration
   */
  async setupDashboardIntegration() {
    if (!this.client || !this.dashboard) return;
    
    // Setup event handlers for real-time updates
    this.paymentService.onEvent('orderCreated', async (order) => {
      await this.dashboard.handleOrderCreated(order);
    });
    
    this.paymentService.onEvent('orderStatusUpdated', async (order) => {
      await this.dashboard.handleOrderStatusUpdated(order);
    });
    
    console.log('📊 Dashboard integration setup complete');
  }

  /**
   * Check if migration from legacy system is complete
   */
  async checkMigrationStatus() {
    try {
      const migrationData = loadData('migration-status') || {};
      this.migrationComplete = migrationData.completed || false;
      this.legacyMode = !this.migrationComplete;
      
      if (this.legacyMode) {
        console.log('⚠️  Running in legacy compatibility mode');
      } else {
        console.log('✅ Unified system fully active');
      }
      
    } catch (error) {
      console.warn('Migration status check failed, assuming legacy mode');
      this.legacyMode = true;
    }
  }

  /**
   * Create shop purchase order using unified system
   */
  async createShopOrder({
    userId,
    teamId,
    itemKey,
    playerName = null,
    quantity = 1,
    paymentMethod,
    guildId,
    channelId,
    interaction
  }) {
    try {
      // Get item details from DevShop
      const item = this.devShop.getItem(itemKey);
      if (!item) {
        throw new Error(`Item not found: ${itemKey}`);
      }

      // Validate purchase with DevShop service
      const tier = teamService.getTeamTier(teamId);
      const purchases = loadData('purchases') || [];
      const validation = this.devShop.validatePurchase(itemKey, tier, teamId, playerName, purchases);
      
      if (!validation.valid) {
        throw new Error(validation.reason);
      }

      // Calculate total price
      const totalPrice = item.price * quantity;

      // Create order in unified system
      const order = await this.paymentService.createOrder({
        type: ORDER_TYPE.SHOP,
        userId,
        teamId,
        itemKey,
        itemLabel: item.label,
        playerName,
        quantity,
        amount: totalPrice,
        method: paymentMethod,
        guildId,
        channelId,
        metadata: {
          tier,
          originalItemData: item,
          validationData: validation
        }
      });

      console.log(`🛒 Created shop order: ${order.id} - ${item.label} ($${totalPrice})`);
      
      return {
        success: true,
        order,
        paymentInstructions: await this.getPaymentInstructions(order)
      };

    } catch (error) {
      console.error('Shop order creation failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create team claim order using unified system
   */
  async createTeamClaimOrder({
    userId,
    teamName,
    paymentMethod,
    guildId,
    channelId
  }) {
    try {
      // Get team info
      const tier = teamService.getTeamTier(teamName);
      if (!tier) {
        throw new Error(`Team not found: ${teamName}`);
      }

      // Check if team is available
      if (!teamService.isTeamAvailable(teamName)) {
        throw new Error(`Team not available: ${teamName}`);
      }

      // Get price from team service
      const teamsData = teamService.getAllTeamsWithStatus();
      const tierData = teamsData[tier];
      const price = tierData?.tierInfo?.startPrice || 0;

      if (price <= 0) {
        throw new Error(`Invalid team price: ${price}`);
      }

      // Create order in unified system
      const order = await this.paymentService.createOrder({
        type: ORDER_TYPE.TEAM_CLAIM,
        userId,
        teamId: teamName,
        itemKey: 'TEAM_CLAIM',
        itemLabel: `${teamName} Team Claim (${tier})`,
        playerName: null,
        quantity: 1,
        amount: price,
        method: paymentMethod,
        guildId,
        channelId,
        metadata: {
          tier,
          teamName,
          originalTeamData: { tier, price }
        }
      });

      console.log(`🏈 Created team claim order: ${order.id} - ${teamName} ($${price})`);
      
      return {
        success: true,
        order,
        paymentInstructions: await this.getPaymentInstructions(order)
      };

    } catch (error) {
      console.error('Team claim order creation failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get payment instructions for an order
   */
  async getPaymentInstructions(order) {
    try {
      if (order.method === PAYMENT_METHOD.PAYPAL) {
        return this.getPayPalInstructions(order);
      } else {
        return this.getManualPaymentInstructions(order);
      }
    } catch (error) {
      console.error('Error getting payment instructions:', error);
      return {
        type: 'error',
        message: 'Unable to generate payment instructions'
      };
    }
  }

  /**
   * Get PayPal payment instructions
   */
  getPayPalInstructions(order) {
    // This would integrate with PayPal API
    return {
      type: 'paypal',
      orderId: order.id,
      amount: order.amount,
      approvalUrl: null, // Would be set by PayPal API
      instructions: [
        '1. Click the PayPal payment button below',
        '2. Complete payment in the PayPal window',
        '3. Your order will be automatically verified and fulfilled',
        '4. You will receive a Discord notification when complete'
      ]
    };
  }

  /**
   * Get manual payment instructions
   */
  getManualPaymentInstructions(order) {
    const methodInstructions = {
      [PAYMENT_METHOD.ZELLE]: {
        platform: 'Zelle',
        recipient: 'league@example.com', // Would come from config
        steps: [
          '1. Open your Zelle app or online banking',
          '2. Send money to: league@example.com',
          `3. Amount: $${order.amount.toFixed(2)}`,
          `4. Memo/Note: ${order.paymentCode}`,
          '5. Take a screenshot of the confirmation',
          '6. Upload receipt using the button below'
        ]
      },
      [PAYMENT_METHOD.CASHAPP]: {
        platform: 'Cash App',
        recipient: '$LeagueHandle', // Would come from config  
        steps: [
          '1. Open Cash App',
          '2. Send money to: $LeagueHandle',
          `3. Amount: $${order.amount.toFixed(2)}`,
          `4. Note: ${order.paymentCode}`,
          '5. Take a screenshot of the confirmation',
          '6. Upload receipt using the button below'
        ]
      },
      [PAYMENT_METHOD.CHIME]: {
        platform: 'Chime Pay Anyone',
        recipient: 'league@example.com', // Would come from config
        steps: [
          '1. Open Chime app',
          '2. Tap "Pay Anyone"',
          '3. Send to: league@example.com',
          `4. Amount: $${order.amount.toFixed(2)}`,
          `5. Message: ${order.paymentCode}`,
          '6. Take a screenshot of the confirmation',
          '7. Upload receipt using the button below'
        ]
      }
    };

    return {
      type: 'manual',
      method: order.method,
      orderId: order.id,
      paymentCode: order.paymentCode,
      amount: order.amount,
      ...methodInstructions[order.method],
      processingTime: 'Manual verification required (5-30 minutes during business hours)'
    };
  }

  /**
   * Process order verification (staff action)
   */
  async verifyOrder(orderId, staffUserId, verificationData = {}) {
    try {
      const order = await this.paymentService.verifyPayment(orderId, staffUserId, {
        verificationMethod: 'manual_staff',
        staffUserId,
        verifiedAt: new Date().toISOString(),
        ...verificationData
      });

      // Fulfill the order based on type
      await this.fulfillOrder(order.id, staffUserId);

      return {
        success: true,
        order,
        message: `Order ${orderId} verified and fulfilled successfully`
      };

    } catch (error) {
      console.error('Order verification failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Fulfill an order (complete the purchase)
   */
  async fulfillOrder(orderId, staffUserId = 'system') {
    try {
      const order = await this.paymentService.getOrder(orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      // Fulfill based on order type
      switch (order.type) {
        case ORDER_TYPE.SHOP:
          return await this.fulfillShopOrder(order, staffUserId);
        
        case ORDER_TYPE.TEAM_CLAIM:
          return await this.fulfillTeamClaimOrder(order, staffUserId);
          
        default:
          throw new Error(`Unknown order type: ${order.type}`);
      }

    } catch (error) {
      console.error('Order fulfillment failed:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Fulfill shop order
   */
  async fulfillShopOrder(order, staffUserId) {
    try {
      // Add purchase to legacy system for compatibility
      const purchases = loadData('purchases') || [];
      const newPurchase = {
        id: order.id,
        userId: order.userId,
        teamId: order.teamId,
        itemKey: order.itemKey,
        itemLabel: order.itemLabel,
        playerName: order.playerName,
        quantity: order.quantity,
        price: order.amount,
        timestamp: Date.now(),
        fulfilledBy: staffUserId,
        fulfilledAt: new Date().toISOString(),
        unifiedOrderId: order.id
      };

      purchases.push(newPurchase);
      saveData('purchases', purchases);

      // Update wallet if applicable
      if (order.metadata?.affectsWallet) {
        await walletService.addTransaction(order.userId, -order.amount, 
          `Shop Purchase: ${order.itemLabel}`, order.id);
      }

      // Mark order as fulfilled in unified system
      await this.paymentService.fulfillOrder(order.id, staffUserId, {
        fulfillmentMethod: 'shop_integration',
        legacyPurchaseId: newPurchase.id
      });

      return {
        success: true,
        fulfillmentType: 'shop',
        purchaseId: newPurchase.id,
        message: `Shop order fulfilled: ${order.itemLabel}`
      };

    } catch (error) {
      console.error('Shop order fulfillment failed:', error);
      throw error;
    }
  }

  /**
   * Fulfill team claim order
   */
  async fulfillTeamClaimOrder(order, staffUserId) {
    try {
      const teamClaimManager = require('./team-claim-manager');
      
      // Check if this order has a claim ID (new flow)
      const claimId = order.metadata?.claimId;
      
      let claimResult;
      if (claimId) {
        // New flow: Complete existing pending claim
        const guild = order.guildId ? await this.client?.guilds?.fetch(order.guildId) : null;
        claimResult = await teamClaimManager.completeTeamClaim(claimId, guild);
      } else {
        // Legacy flow: Direct claim through team service  
        claimResult = await teamService.claimTeamByPayment(
          order.userId, 
          order.teamId, 
          order.id
        );
      }

      if (!claimResult.success) {
        throw new Error(`Team claim failed: ${claimResult.error}`);
      }

      // Update wallet
      await walletService.addTransaction(order.userId, -order.amount, 
        `Team Claim: ${order.teamId}`, order.id);

      // Mark order as fulfilled
      await this.paymentService.fulfillOrder(order.id, staffUserId, {
        fulfillmentMethod: claimId ? 'team_claim_manager' : 'team_claim_integration',
        teamClaimResult: claimResult
      });

      return {
        success: true,
        fulfillmentType: 'team_claim',
        teamId: order.teamId,
        claimResult,
        message: `Team claim fulfilled: ${order.teamId}`
      };

    } catch (error) {
      console.error('Team claim fulfillment failed:', error);
      throw error;
    }
  }

  /**
   * Get order status for user
   */
  async getOrderStatus(orderId) {
    try {
      const order = await this.paymentService.getOrder(orderId);
      if (!order) {
        return { success: false, error: 'Order not found' };
      }

      return {
        success: true,
        order,
        status: order.status,
        canCancel: order.status === ORDER_STATUS.PENDING,
        estimatedCompletion: this.getEstimatedCompletion(order)
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get estimated completion time for order
   */
  getEstimatedCompletion(order) {
    if (order.status === ORDER_STATUS.FULFILLED) {
      return 'Completed';
    }

    if (order.method === PAYMENT_METHOD.PAYPAL) {
      return order.status === ORDER_STATUS.PENDING ? 'Usually instant after payment' : 'Processing...';
    } else {
      return order.status === ORDER_STATUS.PENDING ? 
        'Manual verification required (5-30 minutes)' : 
        'Being processed...';
    }
  }

  /**
   * Cancel pending order
   */
  async cancelOrder(orderId, userId, reason = 'User requested cancellation') {
    try {
      const order = await this.paymentService.getOrder(orderId);
      
      if (!order) {
        throw new Error('Order not found');
      }

      if (order.userId !== userId) {
        throw new Error('Not authorized to cancel this order');
      }

      if (order.status !== ORDER_STATUS.PENDING) {
        throw new Error('Order cannot be cancelled in current status');
      }

      await this.paymentService.updateOrderStatus(orderId, 'cancelled', {
        cancelledBy: userId,
        cancelledAt: new Date().toISOString(),
        cancellationReason: reason
      }, userId);

      return {
        success: true,
        message: 'Order cancelled successfully'
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get user's orders
   */
  async getUserOrders(userId, limit = 10) {
    try {
      const orders = await this.paymentService.getUserOrders(userId);
      
      // Sort by creation date (newest first) and limit
      const sortedOrders = orders
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit);

      return {
        success: true,
        orders: sortedOrders,
        total: orders.length
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Auto-verify payment by code (webhook/manual entry)
   */
  async autoVerifyPayment(paymentCode, transactionData = {}) {
    try {
      const result = await this.paymentService.autoVerifyByPaymentCode(
        paymentCode, 
        transactionData
      );

      if (result.success) {
        // Auto-fulfill verified orders
        await this.fulfillOrder(result.order.id, 'auto_system');
      }

      return result;

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get dashboard instance for external access
   */
  getDashboard() {
    return this.dashboard;
  }

  /**
   * Get payment service for direct access
   */
  getPaymentService() {
    return this.paymentService;
  }

  /**
   * Check if running in legacy compatibility mode
   */
  isLegacyMode() {
    return this.legacyMode;
  }

  /**
   * Create payment method selection embed
   */
  createPaymentMethodEmbed(orderData) {
    return ShopEmbeds.createPaymentMethodSelection(orderData);
  }

  /**
   * Create payment method buttons
   */
  createPaymentMethodButtons(orderContext) {
    return ShopEmbeds.createPaymentMethodButtons(orderContext);
  }
}

module.exports = {
  UnifiedPaymentIntegration,
  ORDER_STATUS,
  ORDER_TYPE,
  PAYMENT_METHOD
};