const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { MANUAL_PAYMENT_METHODS } = require('../services/payments/manual');
const config = require('../config');

/**
 * Shop Payment System - Embed Collection
 * 
 * Centralized embed definitions for consistent UI across payment flows:
 * - Payment method selection
 * - PayPal checkout
 * - Manual payment instructions
 * - Order status displays
 * - Error/success messaging
 */

class ShopEmbeds {
  
  /**
   * Create payment method selection embed
   * @param {Object} orderData - Order details
   * @returns {EmbedBuilder} Payment selection embed
   */
  static createPaymentMethodSelection(orderData) {
    const { item, playerName, quantity, totalPrice, tier, userTeam } = orderData;
    const { teamUtils } = require('../data/teams');
    
    // Use team colors and logos
    const teamColor = userTeam ? teamUtils.getTeamColor(userTeam) : 0x00ff00;
    const teamLogo = userTeam ? teamUtils.getTeamLogo(userTeam) : null;
    const embed = new EmbedBuilder()
      .setTitle('💳 Choose Payment Method')
      .setDescription('Select how you\'d like to pay for your Dev Shop purchase')
      .setColor(teamColor)
      .addFields(
        { name: 'Item', value: item.label, inline: true },
        { name: 'Price', value: `$${totalPrice}`, inline: true },
        { name: 'Team', value: `${userTeam}`, inline: true }
      );

    // Add team logo as thumbnail for better visual identity
    if (teamLogo) {
      embed.setThumbnail(teamLogo);
    } else {
      // Fallback to NFL logo if team logo is not available
      embed.setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
    }

    if (playerName) {
      embed.addFields({ name: 'Player', value: playerName, inline: true });
    }

    if (quantity > 1) {
      embed.addFields({ name: 'Quantity', value: `${quantity}`, inline: true });
    }

    // Payment method information
    embed.addFields({
      name: '💰 Payment Options',
      value: [
        '🟢 **PayPal (Recommended)** - Instant processing, automated approval',
        '🟡 **Zelle** - Manual verification, 1-24 hour processing',
        '🟡 **Chime Pay Anyone** - Manual verification, 1-24 hour processing', 
        '🟡 **Cash App P2P** - Manual verification, 1-24 hour processing'
      ].join('\n'),
      inline: false
    });

    embed.addFields({
      name: '⚡ Processing Times',
      value: [
        '**PayPal:** Instant (automated)',
        '**Manual Methods:** Staff approval required (1-24 hours)',
        '**Weekend/Holidays:** Manual methods may take longer'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Payment Method Selection' });
    } else {
      embed.setFooter({ text: 'Select your preferred payment method below' });
    }

    return embed;
  }

  /**
   * Create PayPal checkout embed
   * @param {Object} orderData - Order details
   * @param {Object} paypalOrder - PayPal order response
   * @returns {EmbedBuilder} PayPal checkout embed
   */
  static createPayPalCheckout(orderData, paypalOrder) {
    const { item, totalPrice, playerName, userTeam } = orderData;
    const { teamUtils } = require('../data/teams');
    
    // Use team branding or PayPal blue
    const teamColor = userTeam ? teamUtils.getTeamColor(userTeam) : 0x0070ba;
    const teamLogo = userTeam ? teamUtils.getTeamLogo(userTeam) : null;
    const embed = new EmbedBuilder()
      .setTitle('💳 PayPal Checkout')
      .setDescription('Click the button below to complete your PayPal payment')
      .setColor(teamColor)
      .addFields(
        { name: 'Item', value: item.label, inline: true },
        { name: 'Amount', value: `$${totalPrice}`, inline: true },
        { name: 'Order ID', value: paypalOrder.orderId.slice(0, 8), inline: true }
      );

    // Add team logo as thumbnail for better visual identity
    if (teamLogo) {
      embed.setThumbnail(teamLogo);
    } else {
      // Fallback to NFL logo if team logo is not available
      embed.setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
    }

    if (userTeam) {
      embed.addFields({ name: 'Team', value: `${userTeam}`, inline: true });
    }

    if (playerName) {
      embed.addFields({ name: 'Player', value: playerName, inline: true });
    }

    embed.addFields({
      name: '🔒 Secure Payment',
      value: 'You\'ll be redirected to PayPal\'s secure checkout. Your upgrade will be processed automatically after payment.',
      inline: false
    });

    embed.addFields({
      name: '⚡ What Happens Next',
      value: [
        '1. Click "Pay with PayPal" below',
        '2. Complete payment on PayPal\'s secure site',
        '3. Return to Discord for instant confirmation',
        '4. Your upgrade will be implemented automatically'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) PayPal Checkout' });
    } else {
      embed.setFooter({ 
        text: 'PayPal • Instant processing • You\'ll receive confirmation within seconds'
      });
    }

    return embed;
  }

  /**
   * Create enhanced manual payment instructions embed
   * @param {string} method - Payment method
   * @param {number} amount - Payment amount
   * @param {string} memoCode - Memo code
   * @param {Object} orderData - Additional order details
   * @returns {EmbedBuilder} Manual payment instructions
   */
  static createManualPaymentInstructions(method, amount, memoCode, orderData = {}) {
    const { item, userTeam, playerName } = orderData;
    const { teamUtils } = require('../data/teams');
    
    // Use team branding
    const teamColor = userTeam ? teamUtils.getTeamColor(userTeam) : 0x00bfff;
    const teamLogo = userTeam ? teamUtils.getTeamLogo(userTeam) : null;
    const methodConfig = {
      [MANUAL_PAYMENT_METHODS.ZELLE]: {
        handle: process.env.MANUAL_ZELLE || 'test-zelle@example.com',
        displayName: 'Zelle',
        emoji: '🟡',
        instructions: [
          '• Open your banking app or Zelle',
          '• Send money to the email/phone above',
          '• Include memo code in the payment note',
          '• Take a screenshot of the confirmation'
        ]
      },
      [MANUAL_PAYMENT_METHODS.CHIME]: {
        handle: process.env.MANUAL_CHIME || '$test-chime-handle',
        displayName: 'Chime Pay Anyone',
        emoji: '🔵',
        instructions: [
          '• Open the Chime app',
          '• Select "Pay Anyone"',
          '• Send to the handle above',
          '• Include memo code in payment note',
          '• Screenshot the payment confirmation'
        ]
      },
      [MANUAL_PAYMENT_METHODS.CASHAPP]: {
        handle: process.env.MANUAL_CASHAPP || '$test-cashapp',
        displayName: 'Cash App P2P',
        emoji: '🟢',
        instructions: [
          '• Open the Cash App',
          '• Send money to the cashtag above',
          '• Include memo code in payment note',
          '• Take a screenshot of the receipt'
        ]
      },
      'paypal': {
        handle: process.env.MANUAL_PAYPAL || 'adaviusg@gmail.com',
        displayName: 'PayPal',
        emoji: '💳',
        instructions: [
          '• Open PayPal app or visit paypal.com',
          '• Select "Send Money" or "Pay Someone"',
          '• Send to the email address above',
          '• Include memo code in the payment note',
          '• Take a screenshot of the confirmation'
        ]
      }
    };

    const config_method = methodConfig[method];
    if (!config_method) {
      throw new Error(`Unsupported payment method: ${method}`);
    }

    const embed = new EmbedBuilder()
      .setTitle(`${config_method.emoji} Manual Payment — Pending`)
      .setDescription(`Complete your ${config_method.displayName} payment to continue`)
      .setColor(teamColor)
      .setTimestamp();

    // Add team logo as thumbnail for better visual identity
    if (teamLogo) {
      embed.setThumbnail(teamLogo);
    } else {
      // Fallback to NFL logo if team logo is not available
      embed.setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
    }

    // Order summary (if provided)
    if (item && userTeam) {
      embed.addFields({
        name: '🛒 Order Summary',
        value: [
          `**Item:** ${item.label}`,
          `**Team:** ${userTeam}`,
          playerName ? `**Player:** ${playerName}` : null,
          `**Amount:** $${amount.toFixed(2)}`
        ].filter(Boolean).join('\n'),
        inline: false
      });
    }

    // Payment details section
    embed.addFields({
      name: '💰 Payment Details',
      value: [
        `**Amount:** $${amount.toFixed(2)}`,
        `**Method:** ${config_method.displayName}`,
        `**Memo Code:** \`${memoCode}\``
      ].join('\n'),
      inline: false
    });

    // Payment destination
    embed.addFields({
      name: `📱 Send Payment To`,
      value: [
        `**${config_method.displayName}:** \`${config_method.handle}\``,
        `**Amount:** $${amount.toFixed(2)}`,
        `**IMPORTANT:** Include memo code \`${memoCode}\` in payment note/description`
      ].join('\n'),
      inline: false
    });

    // Step-by-step instructions
    embed.addFields({
      name: '📋 How to Pay',
      value: config_method.instructions.join('\n'),
      inline: false
    });

    // Next steps
    embed.addFields({
      name: '📤 After Payment',
      value: [
        '1. Take a screenshot of your payment confirmation',
        '2. Click "📤 Upload Receipt" below to submit proof',
        '3. Staff will review and approve your payment',
        '4. Your purchase will be processed once approved'
      ].join('\n'),
      inline: false
    });

    // Important notices
    embed.addFields({
      name: '⚠️ Important Notes',
      value: [
        `• **Must include memo code:** \`${memoCode}\``,
        '• Payment expires in 24 hours if not completed',
        '• Staff approval required (1-24 hour processing)',
        '• Take clear screenshots for faster approval'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) Manual Payment Instructions' });
    } else {
      embed.setFooter({ 
        text: '🔍 Staff approval required • Manual payment system'
      });
    }

    return embed;
  }

  /**
   * Create payment method selection buttons
   * @param {string} orderContext - Encoded order context for button IDs
   * @returns {Array<ActionRowBuilder>} Button components
   */
  static createPaymentMethodButtons(orderContext) {
    const paymentRow = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`paypal_checkout_${orderContext}`)
          .setLabel('PayPal (Auto)')
          .setEmoji('💚')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`manual_zelle_${orderContext}`)
          .setLabel('Zelle (Manual)')
          .setEmoji('🟡')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`manual_chime_${orderContext}`)
          .setLabel('Chime (Manual)')
          .setEmoji('🔵')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`manual_cashapp_${orderContext}`)
          .setLabel('Cash App (Manual)')
          .setEmoji('🟢')
          .setStyle(ButtonStyle.Primary)
      );

    const cancelRow = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`cancel_payment_${orderContext}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Danger)
      );

    return [paymentRow, cancelRow];
  }

  /**
   * Create PayPal checkout buttons
   * @param {string} approveUrl - PayPal approval URL
   * @param {string} customId - PayPal custom ID for cancellation
   * @returns {ActionRowBuilder} PayPal buttons
   */
  static createPayPalButtons(approveUrl, customId) {
    return new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setLabel('Pay with PayPal')
          .setURL(approveUrl)
          .setStyle(ButtonStyle.Link)
          .setEmoji('💳'),
        new ButtonBuilder()
          .setCustomId(`cancel_paypal_${customId}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );
  }

  /**
   * Create success embed for completed payments
   * @param {Object} orderData - Order completion details
   * @param {string} paymentMethod - Payment method used
   * @returns {EmbedBuilder} Success embed
   */
  static createPaymentSuccess(orderData, paymentMethod) {
    const { item, totalPrice, userTeam, playerName, orderId } = orderData;
    const { teamUtils } = require('../data/teams');
    
    // Use team branding for success
    const teamColor = userTeam ? teamUtils.getTeamColor(userTeam) : 0x00ff00;
    const teamLogo = userTeam ? teamUtils.getTeamLogo(userTeam) : null;
    const embed = new EmbedBuilder()
      .setTitle('✅ Payment Successful!')
      .setDescription('Your Dev Shop purchase has been completed')
      .setColor(teamColor)
      .addFields(
        { name: 'Item', value: item.label, inline: true },
        { name: 'Amount', value: `$${totalPrice}`, inline: true },
        { name: 'Payment Method', value: paymentMethod, inline: true },
        { name: 'Team', value: `${userTeam}`, inline: true }
      );

    // Add team logo as thumbnail for better visual identity
    if (teamLogo) {
      embed.setThumbnail(teamLogo);
    } else {
      // Fallback to NFL logo if team logo is not available
      embed.setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
    }

    if (playerName) {
      embed.addFields({ name: 'Player', value: playerName, inline: true });
    }

    if (orderId) {
      embed.addFields({ name: 'Order ID', value: orderId.slice(0, 8), inline: true });
    }

    embed.addFields({
      name: '🎯 What Happens Next',
      value: [
        '• Your upgrade will be implemented in-game',
        '• You\'ll receive a confirmation message when complete',
        '• Use `/my-purchases` to track implementation status',
        '• Contact commissioners if you have any questions'
      ].join('\n'),
      inline: false
    });

    embed.setTimestamp();
    
    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) Payment Successful' });
    } else {
      embed.setFooter({ text: 'Thank you for your purchase! 🎮' });
    }

    return embed;
  }

  /**
   * Create error embed for payment failures
   * @param {string} errorMessage - Error description
   * @param {string} errorType - Type of error (validation, payment, etc.)
   * @returns {EmbedBuilder} Error embed
   */
  static createPaymentError(errorMessage, errorType = 'payment') {
    const embed = new EmbedBuilder()
      .setTitle('❌ Payment Error')
      .setDescription(errorMessage)
      .setColor(0xff4444)
      .addFields({
        name: '🔄 What You Can Do',
        value: [
          '• Try running `/shop buy` again',
          '• Check that you have a claimed team',
          '• Ensure you meet the purchase requirements',
          '• Contact commissioners if the problem persists'
        ].join('\n'),
        inline: false
      })
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: `(TEST MODE) ${errorType} Error` });
    } else {
      embed.setFooter({ text: 'Dev Shop Error • Try again or contact staff' });
    }

    return embed;
  }

  /**
   * Create order expired embed
   * @param {Object} orderData - Expired order details
   * @returns {EmbedBuilder} Expiration embed
   */
  static createOrderExpired(orderData = {}) {
    const { item, memoCode } = orderData;
    
    const embed = new EmbedBuilder()
      .setTitle('⏰ Payment Window Expired')
      .setDescription('This payment window has expired after 24 hours of inactivity.')
      .setColor(0xffaa00);

    if (item) {
      embed.addFields({ name: 'Item', value: item.label, inline: true });
    }

    if (memoCode) {
      embed.addFields({ name: 'Memo Code', value: memoCode, inline: true });
    }

    embed.addFields({
      name: '🔄 To Purchase Again',
      value: [
        '• Run `/shop buy` with the same item',
        '• Select your payment method again',
        '• Complete payment within 24 hours',
        '• New memo codes will be generated'
      ].join('\n'),
      inline: false
    });

    embed.setTimestamp();
    
    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) Order Expired' });
    } else {
      embed.setFooter({ text: 'Orders expire automatically after 24 hours' });
    }

    return embed;
  }
}

module.exports = {
  ShopEmbeds
};