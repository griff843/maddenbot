/**
 * Commissioner Action Handlers
 * Handles commissioner button interactions for order management
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { loadData, saveData } = require('../storage');
const { UnifiedPaymentService } = require('../payments/unified-payment-service');
const config = require('../../config');

class CommissionerActionService {
  constructor() {
    this.unifiedPaymentService = new UnifiedPaymentService();
  }

  /**
   * Handle commissioner button interactions
   * @param {Interaction} interaction - Discord button interaction
   */
  async handleCommissionerAction(interaction) {
    const customId = interaction.customId;
    
    // Extract action and order ID
    if (customId.startsWith('approve_payment_')) {
      const orderId = customId.replace('approve_payment_', '');
      await this.approvePayment(interaction, orderId);
    } else if (customId.startsWith('reject_payment_')) {
      const orderId = customId.replace('reject_payment_', '');
      await this.showRejectModal(interaction, orderId);
    } else if (customId.startsWith('mark_fulfilled_')) {
      const orderId = customId.replace('mark_fulfilled_', '');
      await this.markFulfilled(interaction, orderId);
    } else if (customId.startsWith('view_order_details_')) {
      const orderId = customId.replace('view_order_details_', '');
      await this.showOrderDetails(interaction, orderId);
    } else if (customId.startsWith('request_more_info_')) {
      const orderId = customId.replace('request_more_info_', '');
      await this.showMoreInfoModal(interaction, orderId);
    }
  }

  /**
   * Approve a payment
   * @param {Interaction} interaction - Discord interaction
   * @param {string} orderId - Order ID
   */
  async approvePayment(interaction, orderId) {
    try {
      // Check if interaction is already deferred or replied to
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 }); // Ephemeral
      }

      // Load order
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
        });
        return;
      }

      if (order.status !== 'pending') {
        await interaction.editReply({
          content: `❌ Order ${orderId} is not in pending status (current: ${order.status})`,
        });
        return;
      }

      // Update order status to 'paid'
      await this.unifiedPaymentService.updateOrderStatus(orderId, 'paid', {
        approvedBy: interaction.user.id,
        approvedAt: Date.now()
      });

      // Update data based on order type
      await this.processOrderApproval(order, interaction.guild);

      // Notify player via DM
      await this.notifyPlayerApproval(interaction.client, order);

      // Log to order history
      const { OrderNotificationService } = require('./order-notifications');
      const notificationService = new OrderNotificationService(interaction.client);
      await notificationService.logOrderHistory(order, 'approved', interaction.user);

      // Send ready for fulfillment notification
      await notificationService.notifyReadyForFulfillment(order, interaction.user);

      // Update the original embed to show approved status
      await this.updateOriginalEmbed(interaction, order, 'approved', interaction.user);

      await interaction.editReply({
        content: `✅ Payment approved for order ${orderId}. Player has been notified and order is ready for implementation.`,
      });

    } catch (error) {
      console.error('Error approving payment:', error);
      await interaction.editReply({
        content: '❌ An error occurred while approving the payment.',
      });
    }
  }

  /**
   * Show reject payment modal
   * @param {Interaction} interaction - Discord interaction
   * @param {string} orderId - Order ID
   */
  async showRejectModal(interaction, orderId) {
    const modal = new ModalBuilder()
      .setCustomId(`reject_modal_${orderId}`)
      .setTitle('Reject Payment');

    const reasonInput = new TextInputBuilder()
      .setCustomId('reject_reason')
      .setLabel('Reason for rejection')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Enter reason why payment was rejected (will be sent to player)')
      .setRequired(true)
      .setMaxLength(500);

    const actionRow = new ActionRowBuilder().addComponents(reasonInput);
    modal.addComponents(actionRow);

    await interaction.showModal(modal);
  }

  /**
   * Handle reject payment modal submission
   * @param {Interaction} interaction - Discord modal interaction
   */
  async handleRejectModal(interaction) {
    try {
      const orderId = interaction.customId.replace('reject_modal_', '');
      const reason = interaction.fields.getTextInputValue('reject_reason');

      // Check if interaction is already deferred or replied to
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 }); // Ephemeral
      }

      // Load order
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
        });
        return;
      }

      // Update order status to 'rejected'
      await this.unifiedPaymentService.updateOrderStatus(orderId, 'rejected', {
        rejectedBy: interaction.user.id,
        rejectedAt: Date.now(),
        rejectionReason: reason
      });

      // Notify player via DM
      await this.notifyPlayerRejection(interaction.client, order, reason);

      // Log to order history
      const { OrderNotificationService } = require('./order-notifications');
      const notificationService = new OrderNotificationService(interaction.client);
      await notificationService.logOrderHistory(order, 'rejected', interaction.user, reason);

      // Update the original embed to show rejected status
      await this.updateOriginalEmbed(interaction, order, 'rejected', interaction.user, reason);

      await interaction.editReply({
        content: `❌ Payment rejected for order ${orderId}. Player has been notified with the reason.`,
      });

    } catch (error) {
      console.error('Error rejecting payment:', error);
      await interaction.editReply({
        content: '❌ An error occurred while rejecting the payment.',
      });
    }
  }

  /**
   * Mark order as fulfilled
   * @param {Interaction} interaction - Discord interaction  
   * @param {string} orderId - Order ID
   */
  async markFulfilled(interaction, orderId) {
    try {
      // Check if interaction is already deferred or replied to
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 }); // Ephemeral
      }

      // Load order
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
        });
        return;
      }

      if (order.status !== 'paid') {
        await interaction.editReply({
          content: `❌ Order ${orderId} is not in paid status (current: ${order.status})`,
        });
        return;
      }

      // Update order status to 'fulfilled'
      await this.unifiedPaymentService.updateOrderStatus(orderId, 'fulfilled', {
        fulfilledBy: interaction.user.id,
        fulfilledAt: Date.now()
      });

      // Notify player via DM
      await this.notifyPlayerFulfillment(interaction.client, order);

      // Log to order history
      const { OrderNotificationService } = require('./order-notifications');
      const notificationService = new OrderNotificationService(interaction.client);
      await notificationService.logOrderHistory(order, 'fulfilled', interaction.user);

      await interaction.editReply({
        content: `🎉 Order ${orderId} marked as fulfilled! Player has been notified that their upgrade is complete.`,
      });

    } catch (error) {
      console.error('Error marking order as fulfilled:', error);
      await interaction.editReply({
        content: '❌ An error occurred while marking the order as fulfilled.',
      });
    }
  }

  /**
   * Show detailed order information
   * @param {Interaction} interaction - Discord interaction
   * @param {string} orderId - Order ID
   */
  async showOrderDetails(interaction, orderId) {
    try {
      // Check if interaction is already deferred or replied to
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 }); // Ephemeral
      }

      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        if (interaction.deferred) {
          await interaction.editReply({
            content: `❌ Order not found: ${orderId}`,
          });
        } else {
          await interaction.reply({
            content: `❌ Order not found: ${orderId}`,
            flags: 64
          });
        }
        return;
      }

      const user = await interaction.client.users.fetch(order.userId);
      const embed = this.createOrderDetailsEmbed(order, user);

      if (interaction.deferred) {
        await interaction.editReply({ embeds: [embed] });
      } else {
        await interaction.reply({ embeds: [embed], flags: 64 });
      }

    } catch (error) {
      console.error('Error showing order details:', error);
      try {
        const errorContent = '❌ An error occurred while fetching order details.';
        if (interaction.deferred) {
          await interaction.editReply({ content: errorContent });
        } else if (!interaction.replied) {
          await interaction.reply({ content: errorContent, flags: 64 });
        }
      } catch (replyError) {
        console.error('Failed to send error reply:', replyError);
      }
    }
  }

  /**
   * Create detailed order information embed
   * @param {Object} order - Order details
   * @param {Object} user - Discord user
   * @returns {EmbedBuilder} Order details embed
   */
  createOrderDetailsEmbed(order, user) {
    const { teamUtils } = require('../../data/teams');
    const teamColor = teamUtils.getTeamColor(order.teamId) || 0x0066ff;

    const embed = new EmbedBuilder()
      .setTitle(`📋 Order Details - ${order.id}`)
      .setColor(teamColor)
      .setThumbnail(user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: '👤 Player', value: `${user.displayName || user.username}\n\`${user.id}\``, inline: true },
        { name: '🏈 Team', value: order.teamId, inline: true },
        { name: '⏰ Status', value: order.status.toUpperCase(), inline: true },
        { name: '📦 Item', value: order.itemLabel, inline: true },
        { name: '💰 Amount', value: `$${order.amount}`, inline: true },
        { name: '💳 Method', value: order.method, inline: true },
        { name: '📅 Created', value: `<t:${Math.floor(order.createdAt / 1000)}:F>`, inline: true }
      );

    if (order.playerName) {
      embed.addFields({ name: '🎯 Player Name', value: order.playerName, inline: true });
    }

    if (order.quantity > 1) {
      embed.addFields({ name: '🔢 Quantity', value: `${order.quantity}`, inline: true });
    }

    // Add metadata if available
    if (order.metadata) {
      const metadata = order.metadata;
      let metadataText = '';
      
      if (metadata.originalItemKey) metadataText += `**Original Item:** ${metadata.originalItemKey}\n`;
      if (metadata.tier) metadataText += `**Tier:** ${metadata.tier}\n`;
      if (metadata.originalPrice) metadataText += `**Original Price:** $${metadata.originalPrice}\n`;
      if (metadata.savings) metadataText += `**Savings:** $${metadata.savings}\n`;
      
      if (metadataText) {
        embed.addFields({ name: '📊 Additional Info', value: metadataText, inline: false });
      }

      // Show buy-all items if applicable
      if (metadata.items && Array.isArray(metadata.items)) {
        const itemsList = metadata.items.map(item => 
          `• ${item.label} x${item.quantity}`
        ).join('\n');
        
        embed.addFields({
          name: '📦 Package Contents',
          value: itemsList,
          inline: false
        });
      }
    }

    embed.setTimestamp();
    embed.setFooter({ text: 'Order Details • Commissioner View' });

    return embed;
  }

  /**
   * Process order approval (update purchase limits, prize pool, etc.)
   * @param {Object} order - Order details
   * @param {Guild} guild - Discord guild
   */
  async processOrderApproval(order, guild = null) {
    try {
      // Update purchase history
      const purchases = loadData('purchases') || [];
      
      if (order.type === 'SHOP') {
        // Add to purchase history for shop items
        const purchaseRecord = {
          id: order.id,
          userId: order.userId,
          teamId: order.teamId,
          itemKey: order.itemKey,
          itemLabel: order.itemLabel,
          playerName: order.playerName,
          quantity: order.quantity || 1,
          price: order.amount,
          timestamp: Date.now(),
          status: 'approved'
        };

        purchases.push(purchaseRecord);
        saveData('purchases', purchases);
      }

      // Update prize pool
      const prizepool = loadData('prizepool') || { total: 0, contributions: [] };
      prizepool.total += order.amount;
      prizepool.lastUpdated = Date.now();
      
      // Add contribution record for shop purchases
      if (order.type === 'SHOP' || order.type === 'shop') {
        const contribution = {
          userId: order.userId,
          amount: order.amount,
          reason: `Shop Purchase: ${order.itemLabel}`,
          orderId: order.id,
          timestamp: Date.now()
        };
        
        if (!prizepool.contributions) {
          prizepool.contributions = [];
        }
        prizepool.contributions.push(contribution);
      }
      
      saveData('prizepool', prizepool);

      // Update the pot totals channel display
      try {
        if (guild) {
          const walletService = require('../wallet');
          if (walletService.updatePrizePoolDisplay) {
            await walletService.updatePrizePoolDisplay(guild);
            console.log('✅ Prize pool channel display updated');
          }
          
          // Also create a receipt for shop purchases
          if (order.type === 'SHOP' || order.type === 'shop') {
            const receiptTransaction = {
              id: order.id,
              userId: order.userId,
              teamKey: order.teamId,
              amount: order.amount,
              type: 'Shop Purchase',
              description: order.itemLabel,
              playerName: order.playerName,
              timestamp: Date.now()
            };
            
            if (walletService.createReceipt) {
              await walletService.createReceipt(guild, receiptTransaction);
              console.log('✅ Receipt posted to receipts channel');
            }
          }
        }
      } catch (displayError) {
        console.error('Error updating prize pool display:', displayError);
        // Continue even if display update fails
      }

      console.log(`✅ Order approval processed: ${order.id} - $${order.amount} added to prize pool (new total: $${prizepool.total})`);

    } catch (error) {
      console.error('Error processing order approval:', error);
    }
  }

  /**
   * Send DM notification to player about payment approval
   * @param {Client} client - Discord client
   * @param {Object} order - Order details
   */
  async notifyPlayerApproval(client, order) {
    try {
      const user = await client.users.fetch(order.userId);
      
      const embed = new EmbedBuilder()
        .setTitle('✅ Payment Approved!')
        .setDescription('Your payment has been verified and approved by commissioners.')
        .setColor(0x00ff00)
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '💰 Amount', value: `$${order.amount}`, inline: true },
          { name: '🏈 Team', value: order.teamId, inline: true }
        );

      if (order.playerName) {
        embed.addFields({ name: '👤 Player', value: order.playerName, inline: true });
      }

      embed.addFields({
        name: '🎮 What\'s Next?',
        value: [
          '• Your upgrade will be implemented in Madden',
          '• You\'ll receive another notification when complete',
          '• Use `/my-purchases` to track progress',
          '• Contact commissioners if you have questions'
        ].join('\n'),
        inline: false
      });

      embed.setTimestamp();
      embed.setFooter({ text: 'Thank you for your purchase! 🎮' });

      await user.send({ embeds: [embed] });
      console.log(`✅ Payment approval notification sent to ${user.username}`);

    } catch (error) {
      console.error('Error sending player approval notification:', error);
    }
  }

  /**
   * Send DM notification to player about payment rejection
   * @param {Client} client - Discord client  
   * @param {Object} order - Order details
   * @param {string} reason - Rejection reason
   */
  async notifyPlayerRejection(client, order, reason) {
    try {
      const user = await client.users.fetch(order.userId);
      
      const embed = new EmbedBuilder()
        .setTitle('❌ Payment Rejected')
        .setDescription('Your payment submission has been reviewed and rejected.')
        .setColor(0xff0000)
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '💰 Amount', value: `$${order.amount}`, inline: true },
          { name: '📝 Reason', value: reason, inline: false }
        );

      embed.addFields({
        name: '🔄 What You Can Do',
        value: [
          '• Review the rejection reason above',
          '• Submit a new payment with correct information',
          '• Contact commissioners if you need clarification',
          '• Use `/shop buy` to start a new purchase'
        ].join('\n'),
        inline: false
      });

      embed.setTimestamp();
      embed.setFooter({ text: 'Contact commissioners for assistance' });

      await user.send({ embeds: [embed] });
      console.log(`✅ Payment rejection notification sent to ${user.username}`);

    } catch (error) {
      console.error('Error sending player rejection notification:', error);
    }
  }

  /**
   * Send DM notification to player about order fulfillment
   * @param {Client} client - Discord client
   * @param {Object} order - Order details  
   */
  async notifyPlayerFulfillment(client, order) {
    try {
      const user = await client.users.fetch(order.userId);
      
      let congratsMessage = '';
      if (order.type === 'TEAM') {
        congratsMessage = `🎉 Congratulations! You are now the owner of the **${order.teamId}**!`;
      } else {
        congratsMessage = `🎉 Your ${order.itemLabel} purchase is now complete!`;
      }

      const embed = new EmbedBuilder()
        .setTitle('🎉 Order Complete!')
        .setDescription(congratsMessage)
        .setColor(0x00ff00)
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '🏈 Team', value: order.teamId, inline: true }
        );

      if (order.playerName) {
        embed.addFields({ name: '👤 Player', value: order.playerName, inline: true });
      }

      embed.addFields({
        name: '🎮 Your upgrade is now active in Madden!',
        value: [
          '• Check your team in-game to see the changes',
          '• All upgrades have been applied',
          '• Use `/my-purchases` to view your purchase history',
          '• Thank you for your purchase!'
        ].join('\n'),
        inline: false
      });

      embed.setTimestamp();
      embed.setFooter({ text: 'Enjoy your upgraded team! 🏈' });

      await user.send({ embeds: [embed] });
      console.log(`✅ Order fulfillment notification sent to ${user.username}`);

    } catch (error) {
      console.error('Error sending player fulfillment notification:', error);
    }
  }

  /**
   * Show modal to request more information from player
   * @param {Interaction} interaction - Discord interaction
   * @param {string} orderId - Order ID
   */
  async showMoreInfoModal(interaction, orderId) {
    const modal = new ModalBuilder()
      .setCustomId(`more_info_modal_${orderId}`)
      .setTitle('Request More Information');

    const messageInput = new TextInputBuilder()
      .setCustomId('info_request_message')
      .setLabel('What additional information do you need?')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Enter your message to the player (will be sent via DM)')
      .setRequired(true)
      .setMaxLength(500);

    const actionRow = new ActionRowBuilder().addComponents(messageInput);
    modal.addComponents(actionRow);

    await interaction.showModal(modal);
  }

  /**
   * Handle more info modal submission
   * @param {Interaction} interaction - Discord modal interaction
   */
  async handleMoreInfoModal(interaction) {
    try {
      const orderId = interaction.customId.replace('more_info_modal_', '');
      const message = interaction.fields.getTextInputValue('info_request_message');

      // Check if interaction is already deferred or replied to
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 }); // Ephemeral
      }

      // Load order
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
        });
        return;
      }

      // Send message to player
      await this.sendMoreInfoRequest(interaction.client, order, message, interaction.user);

      // Log to order history
      const { OrderNotificationService } = require('./order-notifications');
      const notificationService = new OrderNotificationService(interaction.client);
      await notificationService.logOrderHistory(order, 'info_requested', interaction.user, message);

      await interaction.editReply({
        content: `✅ Information request sent to player for order ${orderId}.`,
      });

    } catch (error) {
      console.error('Error handling more info modal:', error);
      await interaction.editReply({
        content: '❌ An error occurred while sending the information request.',
      });
    }
  }

  /**
   * Send DM to player requesting more information
   * @param {Client} client - Discord client
   * @param {Object} order - Order details
   * @param {string} message - Commissioner's message
   * @param {Object} commissioner - Commissioner who sent the request
   */
  async sendMoreInfoRequest(client, order, message, commissioner) {
    try {
      const user = await client.users.fetch(order.userId);
      
      const embed = new EmbedBuilder()
        .setTitle('❓ Additional Information Requested')
        .setDescription('A commissioner has requested additional information about your order.')
        .setColor(0xffa500)
        .addFields(
          { name: '📋 Order ID', value: `\`${order.id}\``, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '💰 Amount', value: `$${order.amount}`, inline: true },
          { name: '👨‍💼 Commissioner Message', value: message, inline: false }
        );

      embed.addFields({
        name: '🔄 What You Should Do',
        value: [
          '• Review the commissioner\'s message above',
          '• Provide the requested information in the channel',
          '• Tag a commissioner when you respond',
          '• Include your order ID in your response'
        ].join('\n'),
        inline: false
      });

      embed.setTimestamp();
      embed.setFooter({ text: 'Please respond with the requested information' });

      await user.send({ embeds: [embed] });
      console.log(`✅ More info request sent to ${user.username} for order ${order.id}`);

    } catch (error) {
      console.error('Error sending more info request:', error);
    }
  }

  /**
   * Update original order embed to show new status
   * @param {Interaction} interaction - Discord interaction
   * @param {Object} order - Order details
   * @param {string} status - New status
   * @param {Object} commissioner - Commissioner who took action
   * @param {string} reason - Optional reason (for rejections)
   */
  async updateOriginalEmbed(interaction, order, status, commissioner, reason = null) {
    try {
      // This would update the original embed in the #new-orders channel
      // Implementation depends on how we want to handle this
      // For now, we'll just log it
      console.log(`Order ${order.id} status updated to ${status} by ${commissioner.username}`);
    } catch (error) {
      console.error('Error updating original embed:', error);
    }
  }
}

module.exports = { CommissionerActionService };