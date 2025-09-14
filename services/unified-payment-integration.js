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

        case ORDER_TYPE.BID:
        case 'bid_win':
          return await this.fulfillBidOrder(order, staffUserId);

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
   * Fulfill team claim order - Complete workflow matching bid fulfillment
   */
  async fulfillTeamClaimOrder(order, staffUserId) {
    const startTime = Date.now();
    console.log(`🏗️ Starting team claim fulfillment for order: ${order?.id || 'unknown'}`);

    try {
      // Input validation
      if (!order) {
        throw new Error('Order is required for team claim fulfillment');
      }

      if (!order.userId) {
        throw new Error('Order must have a userId');
      }

      // Extract and validate order data
      const teamName = order.teamName || order.itemId || order.teamId;
      const userId = order.userId;
      const amount = order.amount || 0;

      if (!teamName) {
        throw new Error('Team name not found in order data');
      }

      if (amount <= 0) {
        throw new Error(`Invalid claim amount: ${amount}`);
      }

      console.log(`🏗️ Processing team claim: ${userId} claims ${teamName} for $${amount}`);

      // Load services with validation
      const teamClaimManager = require('./team-claim-manager');
      const teamService = require('./teams');

      if (!teamService || typeof teamService.claimTeam !== 'function') {
        throw new Error('TeamService or claimTeam method not available');
      }

      // Step 1: Complete team claim (handle both new and legacy flows)
      let claimResult;
      const claimId = order.metadata?.claimId;

      if (claimId) {
        // New flow: Complete existing pending claim
        console.log(`🔗 Completing existing claim: ${claimId}`);
        const guild = order.guildId ? await this.client?.guilds?.fetch(order.guildId) : null;
        claimResult = await teamClaimManager.completeTeamClaim(claimId, guild);
      } else {
        // Legacy flow: Direct team claim
        console.log(`🏗️ Direct team claim via teamService`);
        if (this.client) {
          const guild = this.client.guilds.cache.first();
          if (guild) {
            claimResult = await teamService.claimTeam(userId, teamName, guild);
          } else {
            throw new Error('No guild found for team claim');
          }
        } else {
          throw new Error('No client available for team claim');
        }
      }

      if (!claimResult || !claimResult.success) {
        throw new Error(`Team claim failed: ${claimResult?.error || 'Unknown error'}`);
      }

      console.log(`✅ Team ${teamName} claimed by user ${userId}`);

      // Step 2: Update pot totals using wallet service (with error isolation)
      try {
        const walletService = require('./wallet');
        walletService.addToPrizePool(userId, amount, `Team Claim: ${teamName}`, teamName);

        if (this.client) {
          const guild = this.client.guilds.cache.first();
          if (guild) {
            await walletService.updatePrizePoolDisplay(guild);
          }
        }
        console.log(`✅ Pot totals updated for ${teamName} claim ($${amount})`);
      } catch (error) {
        console.error(`❌ Failed to update pot totals:`, error);
        // Continue with fulfillment - pot totals failure shouldn't stop claim fulfillment
      }

      // Step 3: Send DM to claimer (with error isolation)
      try {
        await this.sendTeamClaimDM(userId, teamName, amount);
        console.log(`✅ Team claim DM sent to user ${userId}`);
      } catch (error) {
        console.error(`❌ Failed to send team claim DM:`, error);
        // Continue with fulfillment - DM failure shouldn't stop claim fulfillment
      }

      // Step 4: Generate receipt (with error isolation)
      try {
        await this.generateTeamClaimReceipt(order, userId, teamName, amount);
        console.log(`✅ Team claim receipt generated for ${teamName}`);
      } catch (error) {
        console.error(`❌ Failed to generate receipt:`, error);
        // Continue with fulfillment - receipt failure shouldn't stop claim fulfillment
      }

      // Step 5: Update team list display (with error isolation)
      try {
        if (this.client) {
          const guild = this.client.guilds.cache.first();
          if (guild) {
            const teamListService = require('./teamListService');
            await teamListService.scheduleRefresh(guild);
            console.log(`✅ Team list refresh scheduled`);
          }
        }
      } catch (error) {
        console.error(`❌ Failed to refresh team list:`, error);
        // Continue with fulfillment - team list failure shouldn't stop claim fulfillment
      }

      // Step 6: Mark order as fulfilled
      await this.paymentService.fulfillOrder(order.id, staffUserId, {
        fulfillmentMethod: claimId ? 'team_claim_manager' : 'team_claim_integration',
        teamClaimResult: claimResult
      });

      const processingTime = Date.now() - startTime;
      console.log(`🎉 Team claim fulfillment completed successfully in ${processingTime}ms: ${teamName} assigned to user ${userId}`);

      return {
        success: true,
        fulfillmentType: 'team_claim',
        teamName: teamName,
        userId: userId,
        amount: amount,
        claimResult,
        processingTimeMs: processingTime,
        message: `Team claim fulfilled: ${teamName}`
      };

    } catch (error) {
      const processingTime = Date.now() - startTime;
      console.error(`❌ Team claim fulfillment failed after ${processingTime}ms:`, error);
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

  /**
   * Fulfill bid order (assign team, update pot, etc.)
   * Enhanced with comprehensive error handling and validation
   */
  async fulfillBidOrder(order, staffUserId) {
    const startTime = Date.now();
    console.log(`🎯 Starting bid order fulfillment for order: ${order?.id || 'unknown'}`);

    try {
      // Input validation
      if (!order) {
        throw new Error('Order is required for bid fulfillment');
      }

      if (!order.userId) {
        throw new Error('Order must have a userId');
      }

      // Extract and validate order data
      const teamName = order.teamName || order.itemId || order.teamId;
      const userId = order.userId;
      const amount = order.amount || order.bidAmount || 0;

      if (!teamName) {
        throw new Error('Team name not found in order data');
      }

      if (amount <= 0) {
        throw new Error(`Invalid bid amount: ${amount}`);
      }

      console.log(`🎯 Processing bid fulfillment: ${userId} wins ${teamName} for $${amount}`);

      // Load services with validation
      const biddingService = require('./bidding');
      const teamService = require('./teams');

      if (!teamService || typeof teamService.transferTeam !== 'function') {
        throw new Error('TeamService or transferTeam method not available');
      }

      // Step 1: Get current team owner if any
      let currentOwner = null;
      try {
        const teamOwnership = teamService.getTeamOwnership();
        currentOwner = teamOwnership?.[teamName]?.ownerId || null;
        console.log(`📋 Current owner of ${teamName}: ${currentOwner || 'none'}`);
      } catch (error) {
        console.warn(`⚠️ Could not determine current owner for ${teamName}:`, error.message);
      }

      // Step 2: Transfer team ownership using proper team service method
      try {
        if (this.client) {
          const guild = this.client.guilds.cache.first();
          if (!guild) {
            throw new Error('No guild found for team transfer');
          }

          await teamService.transferTeam(currentOwner, userId, teamName, amount, guild);
          console.log(`✅ Team ${teamName} transferred to user ${userId} via teamService`);
        } else {
          // Direct data update if no client available
          const { loadData, saveData } = require('./storage');

          const teams = loadData('teams') || {};
          teams[teamName] = {
            ownerId: userId,
            claimedAt: Date.now(),
            price: amount,
            tier: teamService.getTeamTier(teamName),
            wonFromBid: true
          };
          saveData('teams', teams);

          const users = loadData('users') || {};
          users[userId] = {
            teamKey: teamName,
            tier: teamService.getTeamTier(teamName),
            claimedAt: Date.now()
          };
          saveData('users', users);

          console.log(`✅ Team ${teamName} assigned directly to user ${userId} (no client)`);
        }
      } catch (error) {
        console.error(`❌ Failed to transfer team ${teamName}:`, error);
        throw new Error(`Team transfer failed: ${error.message}`);
      }

      // Step 3: Update pot totals using wallet service (with error isolation)
      try {
        await this.updatePotTotals(teamName, amount);
        console.log(`✅ Pot totals updated for ${teamName} win ($${amount})`);
      } catch (error) {
        console.error(`❌ Failed to update pot totals:`, error);
        // Continue with fulfillment - pot totals failure shouldn't stop bid fulfillment
      }

      // Step 4: Send DM to winner (with error isolation)
      try {
        await this.sendBidWinDM(userId, teamName, amount);
        console.log(`✅ Bid win DM sent to user ${userId}`);
      } catch (error) {
        console.error(`❌ Failed to send bid win DM:`, error);
        // Continue with fulfillment - DM failure shouldn't stop bid fulfillment
      }

      // Step 5: Generate receipt (with error isolation)
      try {
        await this.generateBidWinReceipt(order, userId, teamName, amount);
        console.log(`✅ Bid win receipt generated for ${teamName}`);
      } catch (error) {
        console.error(`❌ Failed to generate receipt:`, error);
        // Continue with fulfillment - receipt failure shouldn't stop bid fulfillment
      }

      // Step 6: Update team list display (with error isolation and validation)
      try {
        if (this.client) {
          const guild = this.client.guilds.cache.first();
          if (guild) {
            const teamListService = require('./teamListService');

            // Validate that the service and method exist
            if (teamListService && typeof teamListService.scheduleRefresh === 'function') {
              await teamListService.scheduleRefresh(guild);
              console.log(`✅ Team list refresh scheduled`);
            } else {
              console.warn(`⚠️ TeamListService or scheduleRefresh method not available`);
            }
          } else {
            console.warn(`⚠️ No guild available for team list refresh`);
          }
        } else {
          console.warn(`⚠️ No client available for team list refresh`);
        }
      } catch (error) {
        console.error(`❌ Failed to refresh team list:`, error);
        // Continue with fulfillment - team list refresh failure shouldn't stop bid fulfillment
      }

      // Step 7: Mark order as fulfilled in payment service (CRITICAL - must succeed)
      try {
        await this.paymentService.fulfillOrder(order.id, staffUserId, {
          fulfillmentMethod: 'bid_integration_enhanced',
          teamAssigned: teamName,
          transferredFrom: currentOwner,
          amount: amount,
          fulfilledAt: new Date().toISOString(),
          processingTimeMs: Date.now() - startTime
        });
        console.log(`✅ Order ${order.id} marked as fulfilled`);
      } catch (error) {
        console.error(`❌ CRITICAL: Failed to mark order as fulfilled:`, error);
        throw new Error(`Failed to complete order fulfillment: ${error.message}`);
      }

      const totalTime = Date.now() - startTime;
      console.log(`🎉 Bid fulfillment completed successfully in ${totalTime}ms: ${teamName} assigned to user ${userId}`);

      return {
        success: true,
        order,
        teamName,
        userId,
        amount,
        currentOwner,
        processingTimeMs: totalTime,
        message: `Bid fulfilled - ${teamName} transferred to user ${userId} for $${amount}`
      };

    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`❌ Bid fulfillment failed after ${totalTime}ms:`, error);

      // Enhanced error reporting for debugging
      return {
        success: false,
        error: error.message,
        errorType: error.constructor.name,
        orderId: order?.id || 'unknown',
        userId: order?.userId || 'unknown',
        teamName: order?.teamName || order?.itemId || order?.teamId || 'unknown',
        processingTimeMs: totalTime,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Update pot totals for bid win
   */
  async updatePotTotals(teamName, amount) {
    try {
      const walletService = require('./wallet');

      // Add to prize pool using wallet service
      walletService.addToPrizePool(
        'system', // Use system as contributor for bid wins
        amount,
        `Bid Win: ${teamName}`,
        teamName
      );

      // Update pot totals channel display and team list
      if (this.client) {
        const guild = this.client.guilds.cache.first();
        if (guild) {
          // Update prize pool display in pot totals channel
          await walletService.updatePrizePoolDisplay(guild);

          // Schedule team list refresh
          const teamListService = require('./teamListService');
          await teamListService.scheduleRefresh(guild);
        }
      }
    } catch (error) {
      console.error('Failed to update pot totals:', error);
    }
  }

  /**
   * Send DM to bid winner
   */
  async sendBidWinDM(userId, teamName, amount) {
    try {
      if (!this.client) return;

      const user = await this.client.users.fetch(userId);
      await user.send(`🎉 Congratulations! You won the ${teamName} for $${amount}! Your team has been assigned and you should now have access to team channels.`);
    } catch (error) {
      console.error('Failed to send bid win DM:', error);
    }
  }

  /**
   * Generate bid win receipt and post to receipts channel
   */
  async generateBidWinReceipt(order, userId, teamName, amount) {
    try {
      if (!this.client) {
        console.log('No client available for receipt generation');
        return { posted: false, error: 'No client available' };
      }

      const config = require('../config');
      const { teamUtils } = require('../data/teams');
      const { EmbedBuilder } = require('discord.js');

      const receiptChannelId = config.getChannel('RECEIPTS_CHANNEL_ID');
      if (!receiptChannelId) {
        throw new Error('Receipts channel not configured');
      }

      const guild = this.client.guilds.cache.first();
      if (!guild) {
        throw new Error('Guild not found');
      }

      const receiptChannel = guild.channels.cache.get(receiptChannelId);
      if (!receiptChannel) {
        throw new Error('Receipts channel not found');
      }

      // Get team branding
      const teamLogo = teamUtils.getTeamLogo(teamName);
      const teamColor = teamUtils.getTeamColor(teamName);
      const teamTier = teamUtils.getTeamTier(teamName);

      // Create receipt embed for bid win
      const embed = new EmbedBuilder()
        .setTitle('💳 Bid Won — PAID')
        .setDescription(`**${teamName}** has been won through bidding and payment confirmed.`)
        .setColor(teamColor)
        .setThumbnail(teamLogo)
        .addFields(
          {
            name: '👤 Winner',
            value: `<@${userId}>`,
            inline: true
          },
          {
            name: '🏈 Team',
            value: `${teamName}`,
            inline: true
          },
          {
            name: '🏷️ Tier',
            value: teamTier || 'Unknown',
            inline: true
          },
          {
            name: '💰 Winning Bid',
            value: `$${amount}`,
            inline: true
          },
          {
            name: '📝 Order ID',
            value: order.id ? order.id.split('-')[0] : 'N/A',
            inline: true
          },
          {
            name: '🎯 Type',
            value: 'Bid Victory',
            inline: true
          },
          {
            name: '👑 Role Assigned',
            value: `🏈 ${teamName} GM`,
            inline: true
          }
        )
        .setTimestamp();

      // Add payment method if available
      if (order.method) {
        embed.addFields({
          name: '💳 Payment Method',
          value: order.method.toUpperCase(),
          inline: true
        });
      }

      embed.setFooter({
        text: 'Auto-fulfilled — Team role assigned, pot totals updated, and DM sent'
      });

      if (config.isTestMode()) {
        embed.setFooter({
          text: 'Auto-fulfilled — Team role assigned, pot totals updated, and DM sent (TEST MODE)'
        });
      }

      // Post receipt with commissioner mention
      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `<@&${commissionerRoleId}>` : null;

      const message = await receiptChannel.send({
        content: content,
        embeds: [embed]
      });

      console.log(`✅ Posted bid win receipt to #receipts for ${teamName} won by user ${userId}`);

      return {
        posted: true,
        messageId: message.id,
        channelId: receiptChannelId,
        embed: embed.toJSON()
      };

    } catch (error) {
      console.error('Error generating bid win receipt:', error);
      return {
        posted: false,
        error: error.message
      };
    }
  }

  /**
   * Send DM to team claimer
   */
  async sendTeamClaimDM(userId, teamName, amount) {
    try {
      if (!this.client) return;

      const user = await this.client.users.fetch(userId);
      await user.send(`🏗️ Congratulations! You have successfully claimed **${teamName}** for $${amount}! Your team has been assigned and you now have access to team channels.`);
    } catch (error) {
      console.error('Failed to send team claim DM:', error);
    }
  }

  /**
   * Generate team claim receipt and post to receipts channel
   */
  async generateTeamClaimReceipt(order, userId, teamName, amount) {
    try {
      if (!this.client) {
        console.log('No client available for receipt generation');
        return { posted: false, error: 'No client available' };
      }

      const config = require('../config');
      const { teamUtils } = require('../data/teams');
      const { EmbedBuilder } = require('discord.js');

      const receiptChannelId = config.getChannel('RECEIPTS_CHANNEL_ID');
      if (!receiptChannelId) {
        throw new Error('Receipts channel not configured');
      }

      const guild = this.client.guilds.cache.first();
      if (!guild) {
        throw new Error('Guild not found');
      }

      const receiptChannel = guild.channels.cache.get(receiptChannelId);
      if (!receiptChannel) {
        throw new Error('Receipts channel not found');
      }

      // Get team branding
      const teamLogo = teamUtils.getTeamLogo(teamName);
      const teamColor = teamUtils.getTeamColor(teamName);
      const teamTier = teamUtils.getTeamTier(teamName);

      // Create receipt embed for team claim
      const embed = new EmbedBuilder()
        .setTitle('💳 Team Claimed — PAID')
        .setDescription(`**${teamName}** has been successfully claimed and payment confirmed.`)
        .setColor(teamColor)
        .setThumbnail(teamLogo)
        .addFields(
          {
            name: '👤 Claimer',
            value: `<@${userId}>`,
            inline: true
          },
          {
            name: '🏈 Team',
            value: `${teamName}`,
            inline: true
          },
          {
            name: '🏷️ Tier',
            value: teamTier || 'Unknown',
            inline: true
          },
          {
            name: '💰 Amount',
            value: `$${amount}`,
            inline: true
          },
          {
            name: '📝 Order ID',
            value: order.id ? order.id.split('-')[0] : 'N/A',
            inline: true
          },
          {
            name: '🎯 Type',
            value: 'Team Claim',
            inline: true
          },
          {
            name: '👑 Role Assigned',
            value: `🏈 ${teamName} GM`,
            inline: true
          }
        )
        .setTimestamp();

      // Add payment method if available
      if (order.method) {
        embed.addFields({
          name: '💳 Payment Method',
          value: order.method.toUpperCase(),
          inline: true
        });
      }

      embed.setFooter({
        text: 'Auto-fulfilled — Team role assigned, pot totals updated, and DM sent'
      });

      if (config.isTestMode()) {
        embed.setFooter({
          text: 'Auto-fulfilled — Team role assigned, pot totals updated, and DM sent (TEST MODE)'
        });
      }

      // Post receipt with commissioner mention
      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `<@&${commissionerRoleId}>` : null;

      const message = await receiptChannel.send({
        content: content,
        embeds: [embed]
      });

      console.log(`✅ Posted team claim receipt to #receipts for ${teamName} claimed by user ${userId}`);

      return {
        posted: true,
        messageId: message.id,
        channelId: receiptChannelId,
        embed: embed.toJSON()
      };

    } catch (error) {
      console.error('Error generating team claim receipt:', error);
      return {
        posted: false,
        error: error.message
      };
    }
  }
}

module.exports = {
  UnifiedPaymentIntegration,
  ORDER_STATUS,
  ORDER_TYPE,
  PAYMENT_METHOD
};