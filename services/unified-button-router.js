/**
 * Unified Button Router
 *
 * Single point of control for all button interactions to eliminate routing conflicts
 * and "thinking" button states caused by duplicate handlers.
 */

const { EmbedBuilder } = require('discord.js');

class UnifiedButtonRouter {
  constructor(client) {
    this.client = client;

    // Define button routing patterns in priority order - UNIFIED PAYMENT SYSTEM ONLY
    this.routingRules = [
      // Staff/Admin buttons (highest priority)
      {
        pattern: /^(verify_|reject_|fulfill_|extend_|message_|view_|refund_|approve_payment_|reject_payment_|mark_fulfilled_|view_order_details_|request_more_info_)/,
        handler: 'staff',
        command: 'admin',
        method: 'handleStaffButton',
        description: 'Staff/Commissioner actions'
      },

      // Payment Portal buttons (high priority - before unified payment)
      {
        pattern: /^portal_/,
        handler: 'payment_portal',
        command: 'portal',
        method: 'handlePortalButton',
        description: 'Payment portal interface buttons'
      },

      // UNIFIED Payment System (ALL payment buttons route here - no competing handlers)
      {
        pattern: /^(clean_payment_|pay_|paymethod_|payment_complete_|payment_sent_|submit_payment_|manual_|paypal_checkout_|paypal_use_manual_|cancel_payment_|view_transaction_|upload_.*_receipt_|check_.*_order_status_|cancel_.*_order_)/,
        handler: 'unified_payment',
        command: 'pay',
        method: 'handleButton',
        description: 'Unified payment system (ALL payment buttons)'
      },

      // Team-specific NON-payment buttons only
      {
        pattern: /^(team_claim_|pending_team_|claim_team_)(?!.*payment|.*receipt|.*order)/,
        handler: 'team',
        command: 'team',
        method: 'handleButton',
        description: 'Team claim UI buttons (non-payment)'
      },

      // Shop NON-payment buttons only
      {
        pattern: /^shop_(?!.*payment|.*receipt|.*transaction)/,
        handler: 'shop',
        command: 'shop',
        method: 'handleButtonInteraction',
        description: 'Shop UI buttons (non-payment)'
      },

      // Rules buttons
      {
        pattern: /^rules_/,
        handler: 'rules',
        command: 'rules',
        method: 'handleButtonInteraction',
        description: 'Rules and league info buttons'
      }
    ];
  }

  /**
   * Route button interaction to appropriate handler
   */
  async routeButton(interaction) {
    const customId = interaction.customId;

    console.log(`🎯 [ROUTER] Processing button: ${customId} from ${interaction.user.tag}`);

    try {
      // Check if interaction is still valid (not expired)
      if (Date.now() - interaction.createdTimestamp > 2800) { // 2.8 seconds, leaving buffer
        console.log(`⏰ [ROUTER] Interaction expired, skipping: ${customId}`);
        return;
      }

      // Find matching routing rule
      const rule = this.findMatchingRule(customId);

      if (!rule) {
        console.log(`❓ [ROUTER] No routing rule found for: ${customId}`);
        await this.sendUnknownButtonError(interaction);
        return;
      }

      console.log(`📋 [ROUTER] Matched rule: ${rule.description} -> ${rule.command}`);

      // All legacy payment handlers removed - everything routes to unified payment system

      if (rule.handler === 'staff') {
        await this.handleStaffButton(interaction, customId);
        return;
      }

      // Handle payment portal buttons
      if (rule.handler === 'payment_portal') {
        await this.handlePaymentPortalButton(interaction, customId);
        return;
      }

      // Route to command handler
      const command = this.client.commands.get(rule.command);

      if (!command || !command[rule.method]) {
        console.log(`❌ [ROUTER] Handler not found: ${rule.command}.${rule.method}`);
        await this.sendHandlerError(interaction, rule);
        return;
      }

      // Ensure interaction is deferred only once with timeout protection
      if (!interaction.replied && !interaction.deferred) {
        try {
          await interaction.deferReply({ ephemeral: this.isEphemeralButton(customId) });
        } catch (deferError) {
          if (deferError.code === 10062) {
            console.log(`⏰ [ROUTER] Interaction expired during defer: ${customId}`);
            return;
          }
          throw deferError;
        }
      }

      // Call the handler
      await command[rule.method](interaction);

      console.log(`✅ [ROUTER] Successfully routed to ${rule.command}.${rule.method}`);

    } catch (error) {
      // Don't try to respond to expired interactions
      if (error.code === 10062) {
        console.log(`⏰ [ROUTER] Interaction expired: ${customId}`);
        return;
      }

      console.error(`💥 [ROUTER] Error processing button ${customId}:`, error);
      await this.sendRouterError(interaction, error);
    }
  }

  /**
   * Find the first matching routing rule
   */
  findMatchingRule(customId) {
    return this.routingRules.find(rule => rule.pattern.test(customId));
  }

  // REMOVED: All legacy order handlers eliminated - unified payment system handles ALL payment buttons

  /**
   * Handle payment portal buttons
   */
  async handlePaymentPortalButton(interaction, customId) {
    // Check if global paymentPortal is available
    if (global.paymentPortal?.handlePortalButton) {
      console.log(`🏪 [ROUTER] Routing portal button to PaymentPortal: ${customId}`);

      if (!interaction.replied && !interaction.deferred) {
        await interaction.deferReply({ ephemeral: true });
      }

      await global.paymentPortal.handlePortalButton(interaction);
      return;
    }

    await this.sendHandlerError(interaction, { command: 'PaymentPortal', method: 'handlePortalButton' });
  }

  /**
   * Handle staff/admin buttons
   */
  async handleStaffButton(interaction, customId) {
    // Check if global payment dashboard is available
    if (global.paymentDashboard?.handleButtonInteraction) {
      console.log(`👔 [ROUTER] Routing staff button to dashboard: ${customId}`);

      if (!interaction.replied && !interaction.deferred) {
        try {
          await interaction.deferReply({ ephemeral: true });
        } catch (deferError) {
          if (deferError.code === 10062) {
            console.log(`⏰ [ROUTER] Staff interaction expired during defer: ${customId}`);
            return;
          }
          throw deferError;
        }
      }

      await global.paymentDashboard.handleButtonInteraction(interaction);
      return;
    }

    // Fallback to admin command
    const adminCommand = this.client.commands.get('admin');
    if (adminCommand?.handleStaffButton) {
      console.log(`👔 [ROUTER] Routing staff button to admin: ${customId}`);

      if (!interaction.replied && !interaction.deferred) {
        try {
          await interaction.deferReply({ ephemeral: true });
        } catch (deferError) {
          if (deferError.code === 10062) {
            console.log(`⏰ [ROUTER] Admin interaction expired during defer: ${customId}`);
            return;
          }
          throw deferError;
        }
      }

      await adminCommand.handleStaffButton(interaction);
      return;
    }

    await this.sendHandlerError(interaction, { command: 'admin', method: 'handleStaffButton' });
  }

  /**
   * Determine if button should be ephemeral
   */
  isEphemeralButton(customId) {
    // Staff buttons are typically ephemeral
    if (/^(verify_|reject_|fulfill_|extend_|message_|view_|refund_|approve_|mark_)/.test(customId)) {
      return true;
    }

    // Clean payment system - ephemeral for privacy
    if (/^clean_payment_/.test(customId)) {
      return true;
    }

    // Payment portal buttons are ephemeral for privacy
    if (/^portal_/.test(customId)) {
      return true;
    }

    // All payment buttons are ephemeral for privacy
    if (/^(clean_payment_|pay_|paymethod_|submit_payment_|cancel_payment_|payment_sent_|payment_complete_|manual_|paypal_|upload_|check_.*order|cancel_.*order)/.test(customId)) {
      return true;
    }

    // Default to non-ephemeral for public interactions
    return false;
  }

  /**
   * Send unknown button error
   */
  async sendUnknownButtonError(interaction) {
    const embed = new EmbedBuilder()
      .setTitle('❓ Unknown Button')
      .setDescription(`Button \`${interaction.customId}\` is not recognized.`)
      .setColor(0xff6b00)
      .setFooter({ text: 'Please contact staff if this persists' });

    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.editReply({ embeds: [embed] });
      }
    } catch (error) {
      console.error(`Failed to send unknown button error:`, error);
    }
  }

  /**
   * Send handler not found error
   */
  async sendHandlerError(interaction, rule) {
    const embed = new EmbedBuilder()
      .setTitle('⚠️ Handler Error')
      .setDescription(`Handler \`${rule.command}.${rule.method}\` is not available.`)
      .setColor(0xff6b00)
      .setFooter({ text: 'Please contact staff - this is a technical issue' });

    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.editReply({ embeds: [embed] });
      }
    } catch (error) {
      console.error(`Failed to send handler error:`, error);
    }
  }

  /**
   * Send router error
   */
  async sendRouterError(interaction, error) {
    // Don't try to respond to expired interactions
    if (error.code === 10062) {
      console.log(`⏰ [ROUTER] Cannot send error response to expired interaction`);
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('💥 Router Error')
      .setDescription('An error occurred processing this button interaction.')
      .setColor(0xff0000)
      .addFields({
        name: 'Error Details',
        value: `\`\`\`${error.message}\`\`\``,
        inline: false
      })
      .setFooter({ text: 'Please contact staff with this error message' });

    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [embed], ephemeral: true });
      } else {
        await interaction.editReply({ embeds: [embed] });
      }
    } catch (replyError) {
      // Don't log errors for expired interactions
      if (replyError.code !== 10062) {
        console.error(`Failed to send router error:`, replyError);
      }
    }
  }

  /**
   * Get routing statistics
   */
  getStats() {
    return {
      totalRules: this.routingRules.length,
      ruleTypes: this.routingRules.map(rule => rule.handler),
      patterns: this.routingRules.map(rule => rule.pattern.source)
    };
  }
}

module.exports = UnifiedButtonRouter;