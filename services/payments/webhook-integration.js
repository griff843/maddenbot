const { FulfillmentService, FULFILLMENT_SOURCES } = require('./fulfillment');
const config = require('../../config');

/**
 * Webhook Integration for Automatic Fulfillment
 * Handles webhook events from payment providers and triggers fulfillment
 */

class WebhookIntegration {
  constructor() {
    this.fulfillmentService = new FulfillmentService();
    this.TEST_MODE = process.env.TEST_MODE === 'true';
  }

  /**
   * Handle PayPal webhook events
   * @param {Object} event - PayPal webhook event
   * @returns {Object} Processing result
   */
  async handlePayPalWebhook(event) {
    try {
      if (this.TEST_MODE) {
        console.log(`[TEST] Processing PayPal webhook: ${event.event_type}`);
      }

      switch (event.event_type) {
        case 'CHECKOUT.ORDER.COMPLETED':
          return await this.handlePayPalOrderCompleted(event);
        
        case 'PAYMENT.CAPTURE.COMPLETED':
          return await this.handlePayPalPaymentCompleted(event);
          
        case 'CHECKOUT.ORDER.CANCELLED':
        case 'PAYMENT.CAPTURE.DENIED':
        case 'PAYMENT.CAPTURE.REFUNDED':
          return await this.handlePayPalOrderCancelled(event);
          
        default:
          if (this.TEST_MODE) {
            console.log(`[TEST] Unhandled PayPal event type: ${event.event_type}`);
          }
          return { success: true, message: 'Event type not handled', event_type: event.event_type };
      }

    } catch (error) {
      console.error('Error processing PayPal webhook:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Handle PayPal order completion
   * @param {Object} event - PayPal webhook event
   */
  async handlePayPalOrderCompleted(event) {
    try {
      const order = event.resource;
      
      if (!order || !order.id) {
        throw new Error('Invalid PayPal order data');
      }

      // Extract order details
      const paypalOrderId = order.id;
      const purchaseUnits = order.purchase_units?.[0];
      const customId = purchaseUnits?.custom_id; // Our internal order reference
      const amount = parseFloat(purchaseUnits?.amount?.value || '0');

      if (this.TEST_MODE) {
        console.log(`[TEST] PayPal order completed: ${paypalOrderId}, amount: $${amount}`);
      }

      // Try to find matching order in our system
      const matchingOrder = await this.findOrderByPayPalId(paypalOrderId, customId);
      
      if (!matchingOrder) {
        console.log(`⚠️ No matching order found for PayPal ID: ${paypalOrderId}`);
        return { success: true, message: 'No matching order found', skipped: true };
      }

      // Check if already fulfilled
      if (matchingOrder.fulfilledAt) {
        console.log(`ℹ️ Order ${matchingOrder.id} already fulfilled, skipping`);
        return { success: true, message: 'Order already fulfilled', skipped: true };
      }

      // Prepare order for fulfillment
      const fulfillmentOrder = {
        ...matchingOrder,
        paypalOrderId: paypalOrderId,
        status: 'COMPLETED', // PayPal status
        verifiedAt: new Date().toISOString()
      };

      // Trigger fulfillment
      const fulfillmentResult = await this.fulfillmentService.fulfillPaidOrder(
        fulfillmentOrder, 
        FULFILLMENT_SOURCES.PAYPAL
      );

      if (fulfillmentResult.success) {
        console.log(`✅ Auto-fulfilled PayPal order: ${paypalOrderId} -> ${matchingOrder.id}`);
        
        // Notify commissioners about automatic fulfillment
        await this.notifyCommissionersOfAutoFulfillment(fulfillmentOrder, fulfillmentResult);
        
        return { 
          success: true, 
          message: 'Order fulfilled automatically',
          fulfillmentId: fulfillmentResult.fulfillmentId,
          orderId: matchingOrder.id
        };
      } else {
        console.error(`❌ Auto-fulfillment failed for PayPal order ${paypalOrderId}: ${fulfillmentResult.error}`);
        
        // Notify commissioners of failure
        await this.notifyCommissionersOfFailure(fulfillmentOrder, fulfillmentResult.error);
        
        return { 
          success: false, 
          message: 'Auto-fulfillment failed',
          error: fulfillmentResult.error,
          orderId: matchingOrder.id
        };
      }

    } catch (error) {
      console.error('Error handling PayPal order completion:', error);
      throw error;
    }
  }

  /**
   * Handle PayPal payment capture completion
   * @param {Object} event - PayPal webhook event
   */
  async handlePayPalPaymentCompleted(event) {
    // Similar logic to order completion
    // This might be redundant depending on PayPal integration setup
    return await this.handlePayPalOrderCompleted(event);
  }

  /**
   * Handle PayPal order cancellation/refund
   * @param {Object} event - PayPal webhook event
   */
  async handlePayPalOrderCancelled(event) {
    try {
      const order = event.resource;
      const paypalOrderId = order.id || order.billing_agreement_id;

      if (this.TEST_MODE) {
        console.log(`[TEST] PayPal order cancelled/refunded: ${paypalOrderId}`);
      }

      // Find matching order and mark as cancelled
      const matchingOrder = await this.findOrderByPayPalId(paypalOrderId);
      
      if (matchingOrder && matchingOrder.fulfilledAt) {
        console.log(`⚠️ PayPal order ${paypalOrderId} was cancelled/refunded but already fulfilled. Manual review required.`);
        
        await this.notifyCommissionersOfRefund(matchingOrder, event);
      }

      return { success: true, message: 'Cancellation processed' };

    } catch (error) {
      console.error('Error handling PayPal cancellation:', error);
      throw error;
    }
  }

  /**
   * Find order by PayPal ID or custom ID
   * @param {string} paypalOrderId - PayPal order ID
   * @param {string} customId - Custom ID (optional)
   * @returns {Object|null} Matching order
   */
  async findOrderByPayPalId(paypalOrderId, customId = null) {
    // This would need to be implemented based on how PayPal orders are stored
    // For now, return null as a placeholder
    
    if (this.TEST_MODE) {
      console.log(`[TEST] Searching for order with PayPal ID: ${paypalOrderId}, custom: ${customId}`);
    }

    // TODO: Implement actual order lookup
    // This might involve:
    // 1. Checking a PayPal orders table/file
    // 2. Matching by custom_id field
    // 3. Converting to standard order format

    return null;
  }

  /**
   * Notify commissioners of automatic fulfillment
   * @param {Object} order - Fulfilled order
   * @param {Object} fulfillmentResult - Fulfillment result
   */
  async notifyCommissionersOfAutoFulfillment(order, fulfillmentResult) {
    try {
      const client = require('../../index');
      const guild = await client.guilds.fetch(config.env.GUILD_ID);
      
      // Use dev shop channel for notifications
      const notificationChannelId = config.getChannel('DEV_SHOP_CHANNEL_ID');
      if (!notificationChannelId) return;

      const channel = guild.channels.cache.get(notificationChannelId);
      if (!channel) return;

      const { EmbedBuilder } = require('discord.js');
      
      const embed = new EmbedBuilder()
        .setTitle('✅ Automatic Fulfillment Successful')
        .setDescription('A PayPal payment was automatically processed and fulfilled')
        .setColor(0x00ff00)
        .addFields([
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'PayPal ID', value: order.paypalOrderId, inline: true },
          { name: 'User', value: `<@${order.userId}>`, inline: true },
          { name: 'Team', value: order.teamId, inline: true },
          { name: 'Item', value: order.itemKey, inline: true },
          { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true },
          { name: 'Fulfillment ID', value: fulfillmentResult.fulfillmentId, inline: true },
          { name: 'Receipt Posted', value: fulfillmentResult.receiptResult.posted ? '✅' : '❌', inline: true },
          { name: 'Prize Pool Updated', value: fulfillmentResult.prizePoolResult.success ? '✅' : '❌', inline: true }
        ])
        .setTimestamp()
        .setFooter({ text: 'Automatic PayPal Fulfillment' });

      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `<@&${commissionerRoleId}>` : null;

      await channel.send({ content, embeds: [embed] });

      if (this.TEST_MODE) {
        console.log(`[TEST] Notified commissioners of auto-fulfillment: ${order.id}`);
      }

    } catch (error) {
      console.error('Error notifying commissioners of auto-fulfillment:', error);
    }
  }

  /**
   * Notify commissioners of fulfillment failure
   * @param {Object} order - Failed order
   * @param {string} error - Error message
   */
  async notifyCommissionersOfFailure(order, error) {
    try {
      const client = require('../../index');
      const guild = await client.guilds.fetch(config.env.GUILD_ID);
      
      const notificationChannelId = config.getChannel('DEV_SHOP_CHANNEL_ID');
      if (!notificationChannelId) return;

      const channel = guild.channels.cache.get(notificationChannelId);
      if (!channel) return;

      const { EmbedBuilder } = require('discord.js');
      
      const embed = new EmbedBuilder()
        .setTitle('🚨 Automatic Fulfillment Failed')
        .setDescription('A PayPal payment could not be automatically fulfilled')
        .setColor(0xff0000)
        .addFields([
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'PayPal ID', value: order.paypalOrderId || 'Unknown', inline: true },
          { name: 'User', value: `<@${order.userId}>`, inline: true },
          { name: 'Team', value: order.teamId, inline: true },
          { name: 'Item', value: order.itemKey, inline: true },
          { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true },
          { name: 'Error', value: error || 'Unknown error', inline: false },
          { name: 'Action Required', value: 'Manual fulfillment needed using `/fulfillment fulfill`', inline: false }
        ])
        .setTimestamp()
        .setFooter({ text: 'Manual intervention required' });

      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `🚨 <@&${commissionerRoleId}> Manual fulfillment required` : null;

      await channel.send({ content, embeds: [embed] });

    } catch (notificationError) {
      console.error('Error notifying commissioners of fulfillment failure:', notificationError);
    }
  }

  /**
   * Notify commissioners of refund on fulfilled order
   * @param {Object} order - Refunded order
   * @param {Object} event - PayPal event
   */
  async notifyCommissionersOfRefund(order, event) {
    try {
      const client = require('../../index');
      const guild = await client.guilds.fetch(config.env.GUILD_ID);
      
      const notificationChannelId = config.getChannel('DEV_SHOP_CHANNEL_ID');
      if (!notificationChannelId) return;

      const channel = guild.channels.cache.get(notificationChannelId);
      if (!channel) return;

      const { EmbedBuilder } = require('discord.js');
      
      const embed = new EmbedBuilder()
        .setTitle('⚠️ Refund Alert - Already Fulfilled')
        .setDescription('A PayPal payment was refunded but the order was already fulfilled')
        .setColor(0xff9900)
        .addFields([
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'PayPal Event', value: event.event_type, inline: true },
          { name: 'User', value: `<@${order.userId}>`, inline: true },
          { name: 'Team', value: order.teamId, inline: true },
          { name: 'Item', value: order.itemKey, inline: true },
          { name: 'Amount', value: `$${order.amount.toFixed(2)}`, inline: true },
          { name: 'Fulfilled At', value: new Date(order.fulfilledAt).toLocaleString(), inline: true },
          { name: 'Action Required', value: 'Review if caps/upgrades need to be reverted manually', inline: false }
        ])
        .setTimestamp()
        .setFooter({ text: 'Manual review required' });

      const commissionerRoleId = config.getCommissionerRoleId();
      const content = commissionerRoleId ? `⚠️ <@&${commissionerRoleId}> Refund review needed` : null;

      await channel.send({ content, embeds: [embed] });

    } catch (error) {
      console.error('Error notifying commissioners of refund:', error);
    }
  }

  /**
   * Handle Stripe webhook events (future expansion)
   * @param {Object} event - Stripe webhook event
   */
  async handleStripeWebhook(event) {
    // TODO: Implement Stripe webhook handling
    return { success: true, message: 'Stripe webhooks not yet implemented' };
  }

  /**
   * Health check for webhook integration
   * @returns {Object} Health status
   */
  async healthCheck() {
    const issues = [];
    
    // Check if fulfillment service is available
    try {
      await this.fulfillmentService.getFulfillmentStats();
    } catch (error) {
      issues.push(`Fulfillment service unavailable: ${error.message}`);
    }

    // Check if Discord client is available
    try {
      const client = require('../../index');
      if (!client.isReady()) {
        issues.push('Discord client not ready');
      }
    } catch (error) {
      issues.push(`Discord client unavailable: ${error.message}`);
    }

    // Check if required channels are configured
    const requiredChannels = ['DEV_SHOP_CHANNEL_ID'];
    for (const channelKey of requiredChannels) {
      if (!config.getChannel(channelKey)) {
        issues.push(`Required channel not configured: ${channelKey}`);
      }
    }

    return {
      healthy: issues.length === 0,
      issues,
      timestamp: new Date().toISOString(),
      testMode: this.TEST_MODE
    };
  }
}

module.exports = {
  WebhookIntegration
};