const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { DevShopService } = require('../data/devshop');
const { UnifiedPaymentService, ORDER_TYPE, ORDER_STATUS, PAYMENT_METHOD } = require('../services/payments/unified-payment-service');
// Removed - using PAYMENT_METHOD from unified-payment-service instead
const teamService = require('../services/teams');
const walletService = require('../services/wallet');
const { loadData, saveData } = require('../services/storage');
const config = require('../config');

const devShop = new DevShopService();
const unifiedPaymentService = new UnifiedPaymentService();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Dev Shop commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('View the Dev Shop catalog with your tier allowances')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('buy')
        .setDescription('Purchase an item from the Dev Shop')
        .addStringOption(option =>
          option
            .setName('item')
            .setDescription('Item to purchase')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addStringOption(option =>
          option
            .setName('player')
            .setDescription('Player name (required for upgrades, NOT for NP or Age Reduction)')
            .setRequired(false)
        )
        .addIntegerOption(option =>
          option
            .setName('quantity')
            .setDescription('Quantity to purchase (for items like NP points or Age Reduction)')
            .setRequired(false)
            .setMinValue(1)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('buy-all')
        .setDescription('Purchase all available items for your tier (25% discount)')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('limits')
        .setDescription('View your remaining purchase limits')
    ),

  async autocomplete(interaction) {
    const focusedValue = interaction.options.getFocused();
    const userId = interaction.user.id;
    
    // Get user's team and tier
    const userTeam = teamService.getUserTeam(userId);
    if (!userTeam) {
      await interaction.respond([{ name: 'You must claim a team first', value: 'no_team' }]);
      return;
    }

    const tier = teamService.getTeamTier(userTeam);
    if (!tier) {
      await interaction.respond([{ name: 'Invalid team tier', value: 'invalid_tier' }]);
      return;
    }

    // Get available items for tier
    const availableItems = devShop.getItemsForTier(tier);
    const purchases = loadData('purchases') || [];
    
    const filtered = availableItems
      .filter(item => item.label.toLowerCase().includes(focusedValue.toLowerCase()))
      .map(item => {
        const remaining = devShop.getRemainingAllowance(item.key, tier, userTeam, purchases);
        const requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(item.key);
        const indicator = requiresPlayer ? ' 👤' : '';
        return {
          name: `${item.label} - $${item.price} (${remaining} available)${indicator}`,
          value: item.key
        };
      });

    await interaction.respond(filtered.slice(0, 25));
  },

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // Check if user has a team
    const userId = interaction.user.id;
    const userTeam = teamService.getUserTeam(userId);
    
    if (!userTeam) {
      await interaction.reply({
        content: '❌ You must claim a team before using the Dev Shop.',
        flags: 64
      });
      return;
    }

    const tier = teamService.getTeamTier(userTeam);
    if (!tier) {
      await interaction.reply({
        content: '❌ Invalid team tier. Please contact an administrator.',
        flags: 64
      });
      return;
    }

    await interaction.deferReply({ flags: 64 }); // 64 = EPHEMERAL flag

    try {
      switch (subcommand) {
        case 'view':
          await this.handleView(interaction, tier, userTeam);
          break;
        case 'buy':
          await this.handleBuy(interaction, tier, userTeam);
          break;
        case 'buy-all':
          await this.handleBuyAll(interaction, tier, userTeam);
          break;
        case 'limits':
          await this.handleLimits(interaction, tier, userTeam);
          break;
      }
    } catch (error) {
      console.error('Error in shop command:', error);
      await interaction.editReply({
        content: 'An error occurred while processing your request.',
        flags: 64
      });
    }
  },

  async handleView(interaction, tier, userTeam) {
    const availableItems = devShop.getItemsForTier(tier);
    const purchases = loadData('purchases') || [];
    const { teamUtils } = require('../data/teams');

    if (availableItems.length === 0) {
      await interaction.editReply({
        content: `❌ No items available for your tier (${tier}).`,
        flags: 64
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(`🏪 Dev Shop - ${tier} Catalog`)
      .setDescription(`Your team: **${userTeam}**`)
      .setColor(teamUtils.getTeamColor(userTeam))
      .setThumbnail(teamUtils.getTeamLogo(userTeam));

    availableItems.forEach(item => {
      const display = devShop.formatItemDisplay(item.key, tier, userTeam, purchases);
      if (display) {
        embed.addFields({
          name: `${display.label} - $${display.price}`,
          value: `${display.allowanceText}${display.unitLabel !== 'item' ? ` (${display.unitLabel}s)` : ''}`,
          inline: true
        });
      }
    });

    // Add buy-all information
    const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);
    if (buyAllData.items.length > 0) {
      embed.addFields({
        name: '🎁 Buy All Package (25% off)',
        value: `~~$${buyAllData.originalPrice}~~ **$${buyAllData.discountedPrice}**\n(Save $${buyAllData.savings})`,
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    // Add purchase buttons
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('shop_buy_item')
          .setLabel('Buy Item')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('shop_buy_all')
          .setLabel('Buy All (25% off)')
          .setStyle(ButtonStyle.Success)
          .setDisabled(buyAllData.items.length === 0),
        new ButtonBuilder()
          .setCustomId('shop_view_limits')
          .setLabel('View Limits')
          .setStyle(ButtonStyle.Secondary)
      );

    await interaction.editReply({
      embeds: [embed],
      components: [row]
    });
  },

  async handleBuy(interaction, tier, userTeam) {
    const itemKey = interaction.options.getString('item');
    const playerName = interaction.options.getString('player');
    const quantity = interaction.options.getInteger('quantity') || 1;

    if (itemKey === 'no_team') {
      await interaction.editReply({
        content: '❌ You must claim a team before using the Dev Shop.',
        flags: 64
      });
      return;
    }

    if (itemKey === 'invalid_tier') {
      await interaction.editReply({
        content: '❌ Invalid team tier. Please contact an administrator.',
        flags: 64
      });
      return;
    }

    const item = devShop.getItem(itemKey);
    if (!item) {
      await interaction.editReply({
        content: `❌ Item not found: "${itemKey}". Please use autocomplete to select a valid item.`,
        flags: 64
      });
      return;
    }

    const purchases = loadData('purchases') || [];

    // Validate purchase
    const validation = devShop.validatePurchase(itemKey, tier, userTeam, playerName, purchases);
    if (!validation.valid) {
      await interaction.editReply({
        content: `❌ ${validation.reason}`,
        flags: 64
      });
      return;
    }

    // For items requiring player names (excluding NP and AGE_MINUS_1)
    const requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(itemKey);
    if (requiresPlayer && !playerName) {
      await interaction.editReply({
        content: `❌ This item requires a player name. Please specify the \`player\` option.\n\nExample: \`/shop buy item:${item.label} player:John Smith\``,
        flags: 64
      });
      return;
    }

    // Handle quantity for items that support it
    let finalQuantity = 1;
    if (['NP', 'AGE_MINUS_1'].includes(itemKey)) {
      const maxQuantity = devShop.getRemainingAllowance(itemKey, tier, userTeam, purchases);
      finalQuantity = Math.min(quantity, maxQuantity);
      
      if (finalQuantity <= 0) {
        await interaction.editReply({
          content: `❌ No remaining allowance for ${item.label}.`,
          flags: 64
        });
        return;
      }
    }

    const totalPrice = item.price * finalQuantity;

    // Show confirmation modal/embed
    const embed = new EmbedBuilder()
      .setTitle('🛒 Purchase Confirmation')
      .setColor(0xffaa00)
      .addFields(
        { name: 'Item', value: item.label, inline: true },
        { name: 'Price', value: `$${totalPrice}`, inline: true },
        { name: 'Team', value: userTeam, inline: true }
      );

    if (playerName) {
      embed.addFields({ name: 'Player', value: playerName, inline: true });
    }

    if (finalQuantity > 1) {
      embed.addFields({ name: 'Quantity', value: `${finalQuantity}`, inline: true });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    // Encode player name to handle spaces and special characters
    const encodedPlayerName = playerName ? Buffer.from(playerName).toString('base64') : 'none';
    
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`shop_confirm_${itemKey}_${finalQuantity}_${encodedPlayerName}`)
          .setLabel('Confirm Purchase')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('shop_cancel')
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Danger)
      );

    await interaction.editReply({
      embeds: [embed],
      components: [row]
    });
  },

  async handleBuyAll(interaction, tier, userTeam) {
    const purchases = loadData('purchases') || [];
    const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);

    if (buyAllData.items.length === 0) {
      await interaction.editReply({
        content: '❌ No items available to purchase for your tier.',
        flags: 64
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('🎁 Buy All Package Confirmation')
      .setDescription(`Purchase all available items for **${userTeam}** (${tier})`)
      .setColor(0x00ff00)
      .addFields(
        { name: 'Original Price', value: `$${buyAllData.originalPrice}`, inline: true },
        { name: 'Discounted Price', value: `$${buyAllData.discountedPrice}`, inline: true },
        { name: 'You Save', value: `$${buyAllData.savings}`, inline: true }
      );

    const itemsList = buyAllData.items.map(item => 
      `${item.label} x${item.quantity} - $${item.subtotal}`
    ).join('\n');

    embed.addFields({
      name: 'Items Included',
      value: itemsList,
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('shop_confirm_buy_all')
          .setLabel('Confirm Buy All')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('shop_cancel')
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Danger)
      );

    await interaction.editReply({
      embeds: [embed],
      components: [row]
    });
  },

  async handleLimits(interaction, tier, userTeam) {
    const availableItems = devShop.getItemsForTier(tier);
    const purchases = loadData('purchases') || [];

    const embed = new EmbedBuilder()
      .setTitle(`📊 Purchase Limits - ${userTeam} (${tier})`)
      .setColor(0x0066cc);

    availableItems.forEach(item => {
      const remaining = devShop.getRemainingAllowance(item.key, tier, userTeam, purchases);
      const total = item.allow?.[tier] || item.perTeamPerSeason || item.perTeamSeasonMaxPlayersAffected || '∞';
      const used = typeof total === 'number' ? total - remaining : 0;

      let status = remaining > 0 ? '✅' : '❌';
      let unitLabel = item.unitLabel || 'item';
      
      embed.addFields({
        name: `${status} ${item.label}`,
        value: `${used}/${total} used${total !== '∞' ? `, ${remaining} remaining` : ''}`,
        inline: true
      });
    });

    // Special cases display
    const speedPurchases = purchases.filter(p => p.teamId === userTeam && p.itemKey === 'SPEED_PLUS3');
    const speedPlayers = new Set(speedPurchases.map(p => p.playerName));
    
    embed.addFields({
      name: '⚡ Speed +3 Players',
      value: speedPlayers.size > 0 ? 
        `Used: ${speedPlayers.size}/2\nPlayers: ${Array.from(speedPlayers).join(', ')}` :
        'Used: 0/2',
      inline: true
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });
  },

  // Button interaction handlers
  async handleButtonInteraction(interaction) {
    if (!interaction.customId.startsWith('shop_') && 
        !interaction.customId.startsWith('manual_') &&
        !interaction.customId.startsWith('paypal_checkout_') &&
        !interaction.customId.startsWith('paypal_use_manual_') &&
        !interaction.customId.startsWith('submit_payment_') &&
        !interaction.customId.startsWith('view_transaction_') &&
        !interaction.customId.startsWith('cancel_payment_')) return;

    try {
      const userId = interaction.user.id;
      const userTeam = teamService.getUserTeam(userId);
      const tier = teamService.getTeamTier(userTeam);

      // Check if this button will need a modal - DON'T defer for these
      const needsModal = interaction.customId.startsWith('shop_quick_buy_');
      const isQuickBuy = needsModal && interaction.customId.replace('shop_quick_buy_', '');
      
      let requiresPlayer = false;
      if (isQuickBuy) {
        requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(isQuickBuy);
      }
      
      // Only defer if we're NOT going to show a modal
      if (!needsModal || !requiresPlayer) {
        if (!interaction.deferred && !interaction.replied) {
          await interaction.deferReply({ flags: 64 });
        }
      }

      if (!userTeam || !tier) {
        const errorMessage = { content: '❌ You must claim a team before using shop features.' };
        if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else if (!interaction.replied) {
          await interaction.reply({ ...errorMessage, flags: 64 });
        }
        return;
      }

    if (interaction.customId === 'shop_cancel') {
      await interaction.editReply({
        content: '❌ Purchase cancelled.',
        embeds: [],
        components: []
      });
      return;
    }

    if (interaction.customId === 'shop_view_limits') {
      await this.showViewLimits(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId === 'shop_buy_item') {
      await this.showItemSelection(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId === 'shop_buy_all') {
      await this.handleBuyAll(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId.startsWith('shop_quick_buy_')) {
      const itemKey = interaction.customId.replace('shop_quick_buy_', '');
      await this.handleQuickBuy(interaction, itemKey, tier, userTeam);
      return;
    }

    if (interaction.customId === 'shop_back_to_main') {
      await this.handleView(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId.startsWith('shop_confirm_buy_all')) {
      await this.processBuyAll(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId.startsWith('shop_confirm_')) {
      try {
        // Extract data from custom ID: shop_confirm_{itemKey}_{quantity}_{encodedPlayerName}
        const customId = interaction.customId;
        const prefix = 'shop_confirm_';
        const data = customId.substring(prefix.length);
        
        // Split from the end to handle itemKeys with underscores
        const parts = data.split('_');
        if (parts.length < 3) {
          throw new Error('Invalid button format');
        }
        
        // Last two parts are quantity and playerName
        const encodedPlayerName = parts[parts.length - 1];
        const quantity = parseInt(parts[parts.length - 2]);
        // Everything else is the itemKey (which may contain underscores)
        const itemKey = parts.slice(0, -2).join('_');
        
        // Decode player name from base64
        const playerName = encodedPlayerName === 'none' ? null : Buffer.from(encodedPlayerName, 'base64').toString();
        
        await this.processPurchase(interaction, itemKey, quantity, playerName, tier, userTeam);
      } catch (error) {
        console.error('Error parsing shop confirmation:', error);
        await interaction.editReply({
          content: '❌ An error occurred processing your purchase. Please try again.',
          embeds: [],
          components: []
        });
      }
      return;
    }

    // Handle payment method buttons
    if (interaction.customId.startsWith('manual_') || interaction.customId.startsWith('paypal_checkout_')) {
      await this.handlePaymentMethodSelection(interaction, userTeam, tier);
      return;
    }

    // Handle payment proof submission
    if (interaction.customId.startsWith('submit_payment_')) {
      const orderId = interaction.customId.replace('submit_payment_', '');
      await this.handlePaymentProofSubmission(interaction, orderId);
      return;
    }

    // Handle view transaction details
    if (interaction.customId.startsWith('view_transaction_')) {
      const orderId = interaction.customId.replace('view_transaction_', '');
      await this.handleViewTransaction(interaction, orderId);
      return;
    }

    // Handle payment cancellation
    if (interaction.customId.startsWith('cancel_payment_')) {
      await this.handleCancelPayment(interaction);
      return;
    }

    // Handle PayPal fallback to manual payment
    if (interaction.customId.startsWith('paypal_use_manual_')) {
      const orderId = interaction.customId.replace('paypal_use_manual_', '');
      await this.handlePayPalFallbackToManual(interaction, orderId);
      return;
    }
    
    } catch (error) {
      console.error('Error in shop handleButtonInteraction:', error);
      
      try {
        const errorMessage = {
          content: '❌ An error occurred processing your shop action. Please try again or contact staff.',
        };

        if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else if (!interaction.replied) {
          await interaction.reply({ ...errorMessage, flags: 64 });
        }
      } catch (responseError) {
        console.error('Failed to send shop button error response:', responseError);
      }
    }
  },

  async processPurchase(interaction, itemKey, quantity, playerName, tier, userTeam) {
    const item = devShop.getItem(itemKey);
    
    if (!item) {
      await interaction.editReply({
        content: `❌ Item not found: "${itemKey}". Please try again.`,
        embeds: [],
        components: []
      });
      return;
    }
    
    const purchases = loadData('purchases') || [];
    
    // Re-validate
    const validation = devShop.validatePurchase(itemKey, tier, userTeam, playerName, purchases);
    if (!validation.valid) {
      await interaction.editReply({
        content: `❌ Purchase failed: ${validation.reason}`,
        embeds: [],
        components: []
      });
      return;
    }

    // Show payment method selection instead of creating order immediately
    await this.showPaymentMethodSelection(interaction, {
      itemKey,
      itemLabel: item.label,
      quantity,
      playerName,
      totalAmount: item.price * quantity,
      userTeam,
      tier
    });
  },

  async processBuyAll(interaction, tier, userTeam) {
    const purchases = loadData('purchases') || [];
    const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);

    if (buyAllData.items.length === 0) {
      await interaction.editReply({
        content: '❌ No items available to purchase.',
        embeds: [],
        components: []
      });
      return;
    }

    // Show payment method selection instead of creating order immediately
    await this.showPaymentMethodSelection(interaction, {
      itemKey: 'BUY_ALL_PACKAGE',
      itemLabel: `${tier} Buy All Package (25% off)`,
      quantity: buyAllData.items.length,
      playerName: null,
      totalAmount: buyAllData.discountedPrice,
      userTeam,
      tier,
      buyAllData // Include the buy-all specific data
    });
  },

  async showPaymentMethodSelection(interaction, orderData) {
    const { teamUtils } = require('../data/teams');
    
    const embed = new EmbedBuilder()
      .setTitle('💳 Choose Payment Method')
      .setDescription(`Select how you'd like to pay for **${orderData.itemLabel}**`)
      .setColor(teamUtils.getTeamColor(orderData.userTeam))
      .setThumbnail(teamUtils.getTeamLogo(orderData.userTeam))
      .addFields(
        { name: 'Item', value: orderData.itemLabel, inline: true },
        { name: 'Price', value: `$${orderData.totalAmount}`, inline: true },
        { name: 'Team', value: orderData.userTeam, inline: true }
      );

    if (orderData.playerName) {
      embed.addFields({ name: 'Player', value: orderData.playerName, inline: true });
    }

    if (orderData.quantity > 1) {
      embed.addFields({ name: 'Quantity', value: `${orderData.quantity}`, inline: true });
    }

    // Add buy-all specific details
    if (orderData.buyAllData) {
      const itemsList = orderData.buyAllData.items.map(item => 
        `• ${item.label} x${item.quantity}`
      ).join('\n');

      embed.addFields(
        { name: 'Original Price', value: `$${orderData.buyAllData.originalPrice}`, inline: true },
        { name: 'You Save', value: `$${orderData.buyAllData.savings}`, inline: true },
        { name: 'Package Contents', value: itemsList, inline: false }
      );
    }

    // Payment method information
    embed.addFields({
      name: '💰 Payment Options',
      value: [
        '🟢 **PayPal** - Instant processing, automated approval',
        '🟡 **Zelle** - Manual verification, 5-30 min processing',
        '🟡 **Chime Pay Anyone** - Manual verification, 5-30 min processing', 
        '🟡 **Cash App P2P** - Manual verification, 5-30 min processing'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Choose Payment Method' });
    }

    // Create payment method buttons
    const encodedPlayerName = orderData.playerName ? Buffer.from(orderData.playerName).toString('base64') : 'none';
    const orderContext = `SHOP_${orderData.itemKey}_${orderData.quantity}_${encodedPlayerName}_${interaction.user.id}`;
    
    const row1 = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`paypal_checkout_${orderContext}`)
          .setLabel('PayPal')
          .setStyle(ButtonStyle.Success)
          .setEmoji('💳'),
        new ButtonBuilder()
          .setCustomId(`manual_zelle_${orderContext}`)
          .setLabel('Zelle')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('🏦'),
        new ButtonBuilder()
          .setCustomId(`manual_chime_${orderContext}`)
          .setLabel('Chime Pay Anyone')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('💚')
      );

    const row2 = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`manual_cashapp_${orderContext}`)
          .setLabel('Cash App')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('💸'),
        new ButtonBuilder()
          .setCustomId('shop_cancel')
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Danger)
          .setEmoji('❌')
      );

    await interaction.editReply({
      embeds: [embed],
      components: [row1, row2]
    });
  },

  async showItemSelection(interaction, tier, userTeam) {
    const availableItems = devShop.getItemsForTier(tier);
    const purchases = loadData('purchases') || [];
    const { teamUtils } = require('../data/teams');

    if (availableItems.length === 0) {
      await interaction.editReply({
        content: '❌ No items available for your tier.',
        embeds: [],
        components: []
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('🛒 Quick Purchase - Select Item')
      .setDescription(`Click an item below to start payment process for **${userTeam}** (${tier})`)
      .setColor(teamUtils.getTeamColor(userTeam))
      .setThumbnail(teamUtils.getTeamLogo(userTeam));

    // Create item buttons (max 5 per row, 25 total)
    const components = [];
    let currentRow = new ActionRowBuilder();
    let buttonCount = 0;

    availableItems.forEach((item, index) => {
      const remaining = devShop.getRemainingAllowance(item.key, tier, userTeam, purchases);
      
      if (remaining > 0 && buttonCount < 20) { // Limit to 20 buttons (4 rows of 5)
        const requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(item.key);
        
        const button = new ButtonBuilder()
          .setCustomId(`shop_quick_buy_${item.key}`)
          .setLabel(`${item.label} - $${item.price}${requiresPlayer ? ' 👤' : ''}`)
          .setStyle(ButtonStyle.Primary);
        
        currentRow.addComponents(button);
        buttonCount++;
        
        // Start new row after 5 buttons
        if (currentRow.components.length === 5 || index === availableItems.length - 1) {
          components.push(currentRow);
          currentRow = new ActionRowBuilder();
        }
      }
    });

    // Add navigation row
    const navRow = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('shop_back_to_main')
          .setLabel('← Back to Shop')
          .setStyle(ButtonStyle.Secondary)
      );
    
    components.push(navRow);

    // Add instructions
    embed.addFields({
      name: '💡 Quick Purchase',
      value: 'Click any item above to start the payment process instantly.\n\n**Items requiring player names (👤) will ask for details.**',
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Quick Purchase Interface' });
    }

    await interaction.editReply({
      embeds: [embed],
      components: components
    });
  },

  async handleQuickBuy(interaction, itemKey, tier, userTeam) {
    const item = devShop.getItem(itemKey);
    
    if (!item) {
      await interaction.editReply({
        content: `❌ Item not found: "${itemKey}". Please try again.`,
        embeds: [],
        components: []
      });
      return;
    }

    const purchases = loadData('purchases') || [];
    const requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(item.key);
    
    // Check if item requires player name
    if (requiresPlayer) {
      // Show modal for player name input
      await this.showPlayerNameModal(interaction, itemKey, tier, userTeam);
    } else {
      // Directly start payment process for items that don't need player names
      await this.startPaymentProcess(interaction, itemKey, 1, null, tier, userTeam);
    }
  },

  async showPlayerNameModal(interaction, itemKey, tier, userTeam) {
    const item = devShop.getItem(itemKey);
    
    const modal = new ModalBuilder()
      .setCustomId(`shop_player_modal_${itemKey}`)
      .setTitle(`Purchase ${item.label}`);

    const playerInput = new TextInputBuilder()
      .setCustomId('player_name')
      .setLabel('Player Name (Required)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Enter the player name for this upgrade')
      .setRequired(true)
      .setMaxLength(50);

    const actionRow = new ActionRowBuilder().addComponents(playerInput);
    modal.addComponents(actionRow);

    await interaction.showModal(modal);
  },

  async startPaymentProcess(interaction, itemKey, quantity, playerName, tier, userTeam) {
    const item = devShop.getItem(itemKey);
    const purchases = loadData('purchases') || [];
    
    // Validate purchase
    const validation = devShop.validatePurchase(itemKey, tier, userTeam, playerName, purchases);
    if (!validation.valid) {
      await interaction.editReply({
        content: `❌ Purchase failed: ${validation.reason}`,
        embeds: [],
        components: []
      });
      return;
    }

    // Create order through unified payment service
    const order = await unifiedPaymentService.createOrder({
      type: ORDER_TYPE.SHOP,
      userId: interaction.user.id,
      teamId: userTeam,
      itemKey: itemKey,
      itemLabel: item.label,
      playerName: playerName,
      quantity: quantity,
      amount: item.price * quantity,
      method: PAYMENT_METHOD.ZELLE, // Default, user will select
      guildId: interaction.guild.id,
      channelId: interaction.channel.id,
      metadata: {
        originalItemKey: itemKey,
        tier: tier
      }
    });

    // Show payment method selection
    const { teamUtils } = require('../data/teams');
    const { ShopEmbeds } = require('../utils/shop-embeds');
    
    const embed = new EmbedBuilder()
      .setTitle('💳 Choose Payment Method')
      .setDescription(`Select how you'd like to pay for **${item.label}**`)
      .setColor(teamUtils.getTeamColor(userTeam))
      .setThumbnail(teamUtils.getTeamLogo(userTeam))
      .addFields(
        { name: 'Item', value: item.label, inline: true },
        { name: 'Price', value: `$${order.amount}`, inline: true },
        { name: 'Team', value: userTeam, inline: true }
      );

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
        '🟢 **PayPal** - Instant processing, automated approval',
        '🟡 **Zelle** - Manual verification, 5-30 min processing',
        '🟡 **Chime Pay Anyone** - Manual verification, 5-30 min processing', 
        '🟡 **Cash App P2P** - Manual verification, 5-30 min processing'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Choose Payment Method' });
    }

    // Create payment method buttons with order ID for existing order updates
    const orderContext = `SHOP_${itemKey}_${quantity}_${playerName ? Buffer.from(playerName).toString('base64') : 'none'}_${interaction.user.id}_${order.id}`;
    const paymentButtons = ShopEmbeds.createPaymentMethodButtons(orderContext);

    await interaction.editReply({
      embeds: [embed],
      components: paymentButtons
    });
  },

  async showViewLimits(interaction, tier, userTeam) {
    const purchases = loadData('purchases') || [];
    const { teamUtils } = require('../data/teams');
    
    // Filter purchases for this user's team
    const userPurchases = purchases.filter(p => p.teamId === userTeam);
    
    const embed = new EmbedBuilder()
      .setTitle(`📊 Dev Shop Limits - ${userTeam}`)
      .setColor(teamUtils.getTeamColor(userTeam))
      .setDescription(`**Tier ${tier.replace('T', '')} Upgrade Limits**`)
      .setThumbnail(teamUtils.getTeamLogo(userTeam));

    // Get all available items for this tier
    const tierItems = devShop.getItemsForTier(tier);
    
    let limitsText = '';
    
    for (const item of tierItems) {
      if (!item) continue;
      
      const remaining = devShop.getRemainingAllowance(item.key, tier, userTeam, purchases);
      let maxAllowed = remaining;
      
      // Calculate max allowed based on item configuration
      if (item.allow && item.allow[tier]) {
        maxAllowed = item.allow[tier];
      } else if (item.perTeamPerSeason) {
        maxAllowed = item.perTeamPerSeason;
      } else if (item.perTeamSeasonMaxPlayersAffected) {
        maxAllowed = item.perTeamSeasonMaxPlayersAffected;
      }
      const used = maxAllowed - remaining;
      
      const emoji = remaining > 0 ? '🟢' : '🔴';
      
      if (maxAllowed > 0) {
        limitsText += `${emoji} **${item.label}**: ${used}/${maxAllowed} used (${remaining} remaining)\n`;
      } else {
        limitsText += `🔴 **${item.label}**: Not available for your tier\n`;
      }
    }
    
    if (!limitsText) {
      limitsText = 'No upgrade limits to display for your tier.';
    }
    
    embed.addFields({
      name: '📋 Current Usage',
      value: limitsText,
      inline: false
    });
    
    // Show recent purchases
    if (userPurchases.length > 0) {
      const recentPurchases = userPurchases
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 5)
        .map(p => `• ${p.itemLabel}${p.playerName ? ` (${p.playerName})` : ''} - $${p.price}`)
        .join('\n');
        
      embed.addFields({
        name: '🛒 Recent Purchases (Last 5)',
        value: recentPurchases,
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }
    
    // Add back to shop button
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('shop_back_to_main')
          .setLabel('Back to Shop')
          .setStyle(ButtonStyle.Secondary)
      );

    await interaction.editReply({
      embeds: [embed],
      components: [row]
    });
  },

  // Handle modal submissions for player names
  async handlePaymentMethodSelection(interaction, userTeam, tier) {
    try {
      // Parse payment method and context from button ID
      let paymentMethod, orderContext;
      
      if (interaction.customId.startsWith('manual_zelle_')) {
        paymentMethod = PAYMENT_METHOD.ZELLE;
        orderContext = interaction.customId.replace('manual_zelle_', '');
      } else if (interaction.customId.startsWith('manual_cashapp_')) {
        paymentMethod = PAYMENT_METHOD.CASHAPP;
        orderContext = interaction.customId.replace('manual_cashapp_', '');
      } else if (interaction.customId.startsWith('manual_chime_')) {
        paymentMethod = PAYMENT_METHOD.CHIME;
        orderContext = interaction.customId.replace('manual_chime_', '');
      } else if (interaction.customId.startsWith('paypal_checkout_')) {
        paymentMethod = PAYMENT_METHOD.PAYPAL;
        orderContext = interaction.customId.replace('paypal_checkout_', '');
      } else {
        await interaction.editReply({
          content: '❌ Unknown payment method. Please try again.',
          embeds: [],
          components: []
        });
        return;
      }

      // Parse order context: SHOP_itemKey_quantity_playerName_userId_orderId (new format)
      // or SHOP_itemKey_quantity_playerName_userId (legacy format)
      // Note: itemKey may contain underscores, so we need to parse from the end
      const contextParts = orderContext.split('_');
      if (contextParts.length < 5 || contextParts[0] !== 'SHOP') {
        await interaction.editReply({
          content: '❌ Invalid order context. Please start your purchase again.',
          embeds: [],
          components: []
        });
        return;
      }

      // Check if we have order ID in context (new format) or not (legacy format)
      let existingOrderId = null;
      let originalUserId, encodedPlayerName, quantity, itemKey, playerName;
      
      if (contextParts.length >= 6 && contextParts[contextParts.length - 1].startsWith('ORDER-')) {
        // New format: SHOP_itemKey_quantity_playerName_userId_orderId
        existingOrderId = contextParts[contextParts.length - 1];
        originalUserId = contextParts[contextParts.length - 2];
        encodedPlayerName = contextParts[contextParts.length - 3];
        quantity = parseInt(contextParts[contextParts.length - 4]) || 1;
        itemKey = contextParts.slice(1, contextParts.length - 4).join('_');
      } else {
        // Legacy format: SHOP_itemKey_quantity_playerName_userId
        originalUserId = contextParts[contextParts.length - 1];
        encodedPlayerName = contextParts[contextParts.length - 2];
        quantity = parseInt(contextParts[contextParts.length - 3]) || 1;
        itemKey = contextParts.slice(1, contextParts.length - 3).join('_');
      }
      
      playerName = encodedPlayerName === 'none' ? null : Buffer.from(encodedPlayerName, 'base64').toString();

      // Verify user matches
      if (originalUserId !== interaction.user.id) {
        await interaction.editReply({
          content: '❌ This payment button is not for your account.',
          embeds: [],
          components: []
        });
        return;
      }

      // Get item details - handle buy-all package specially
      let item, totalAmount;
      if (itemKey === 'BUY_ALL_PACKAGE') {
        // For buy-all, we need to recalculate the data
        const purchases = loadData('purchases') || [];
        const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);
        
        item = {
          label: `${tier} Buy All Package (25% off)`,
          price: buyAllData.discountedPrice
        };
        totalAmount = buyAllData.discountedPrice;
      } else {
        item = devShop.getItem(itemKey);
        if (!item) {
          await interaction.editReply({
            content: '❌ Item not found. Please start your purchase again.',
            embeds: [],
            components: []
          });
          return;
        }
        totalAmount = item.price * quantity;
      }

      // Check if we have an existing order to update
      if (existingOrderId) {
        try {
          // Update existing order with selected payment method
          await unifiedPaymentService.updateOrderStatus(existingOrderId, 'pending', {
            method: paymentMethod.toUpperCase()
          });
          
          if (paymentMethod === PAYMENT_METHOD.PAYPAL) {
            // Handle PayPal checkout with existing order
            await this.processPayPalPaymentUpdate(interaction, existingOrderId, {
              itemKey,
              itemLabel: item.label,
              quantity,
              playerName,
              totalAmount,
              userTeam,
              tier
            });
          } else {
            // Handle manual payment methods with existing order
            await this.processManualPaymentUpdate(interaction, existingOrderId, paymentMethod, {
              itemKey,
              itemLabel: item.label,
              quantity,
              playerName,
              totalAmount,
              userTeam,
              tier
            });
          }
          return; // Exit early since we updated existing order
        } catch (error) {
          console.error('Error updating existing order:', error);
          // Fall through to create new order if update fails
        }
      }

      // Create new order with selected payment method
      const orderMetadata = {
        originalItemKey: itemKey,
        tier: tier
      };

      // Handle buy-all specific metadata
      if (itemKey === 'BUY_ALL_PACKAGE') {
        // For buy-all, we need to recalculate the data since we don't have it in the button context
        const purchases = loadData('purchases') || [];
        const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);
        
        orderMetadata.originalPrice = buyAllData.originalPrice;
        orderMetadata.savings = buyAllData.savings;
        orderMetadata.items = buyAllData.items;
      }

      // Create order through unified payment service
      const order = await unifiedPaymentService.createOrder({
        type: ORDER_TYPE.SHOP,
        userId: interaction.user.id,
        teamId: userTeam,
        itemKey: itemKey,
        itemLabel: item.label,
        playerName: playerName,
        quantity: quantity,
        amount: totalAmount,
        method: paymentMethod.toUpperCase(),
        guildId: interaction.guild.id,
        channelId: interaction.channel.id,
        metadata: orderMetadata
      });

      if (paymentMethod === PAYMENT_METHOD.PAYPAL) {
        // Handle PayPal checkout with new order
        await this.processPayPalPaymentWithOrder(interaction, order, {
          itemKey,
          itemLabel: item.label,
          quantity,
          playerName,
          totalAmount,
          userTeam,
          tier
        });
      } else {
        // Handle manual payment methods with new order
        await this.processManualPaymentWithOrder(interaction, order, {
          itemKey,
          itemLabel: item.label,
          quantity,
          playerName,
          totalAmount,
          userTeam,
          tier
        });
      }
    } catch (error) {
      console.error('Error handling payment method selection:', error);
      await interaction.editReply({
        content: '❌ An error occurred processing your payment selection. Please try again.',
        embeds: [],
        components: []
      });
    }
  },

  async processPayPalPayment(interaction, orderData) {
    await interaction.editReply({
      content: '⏳ Setting up PayPal payment...',
      embeds: [],
      components: []
    });

    try {
      // Create order through unified payment service
      const order = await unifiedPaymentService.createOrder({
        type: ORDER_TYPE.SHOP,
        userId: interaction.user.id,
        teamId: orderData.userTeam,
        itemKey: orderData.itemKey,
        itemLabel: orderData.itemLabel,
        playerName: orderData.playerName,
        quantity: orderData.quantity,
        amount: orderData.totalAmount,
        method: PAYMENT_METHOD.PAYPAL,
        guildId: interaction.guild.id,
        channelId: interaction.channel.id,
        metadata: {
          originalItemKey: orderData.itemKey,
          tier: orderData.tier
        }
      });

      // For now, show a placeholder since PayPal integration may need additional setup
      const embed = new EmbedBuilder()
        .setTitle('💳 PayPal Payment')
        .setDescription('PayPal integration is being set up. Please use manual payment methods for now.')
        .setColor(0xffa500)
        .addFields(
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'Amount', value: `$${orderData.totalAmount}`, inline: true },
          { name: 'Status', value: 'Pending Setup', inline: true }
        );

      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${order.id}`)
            .setLabel('Use Manual Payment Instead')
            .setStyle(ButtonStyle.Primary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error processing PayPal payment:', error);
      await interaction.editReply({
        content: '❌ Error setting up PayPal payment. Please try a manual payment method.',
        embeds: [],
        components: []
      });
    }
  },

  async processManualPayment(interaction, paymentMethod, orderData) {
    try {
      // Create order through unified payment service
      const order = await unifiedPaymentService.createOrder({
        type: ORDER_TYPE.SHOP,
        userId: interaction.user.id,
        teamId: orderData.userTeam,
        itemKey: orderData.itemKey,
        itemLabel: orderData.itemLabel,
        playerName: orderData.playerName,
        quantity: orderData.quantity,
        amount: orderData.totalAmount,
        method: paymentMethod.toUpperCase(),
        guildId: interaction.guild.id,
        channelId: interaction.channel.id,
        metadata: {
          originalItemKey: orderData.itemKey,
          tier: orderData.tier
        }
      });

      const { ShopEmbeds } = require('../utils/shop-embeds');
      
      // Create manual payment instructions
      const embed = ShopEmbeds.createManualPaymentInstructions(
        paymentMethod,
        orderData.totalAmount,
        order.id,
        {
          item: { label: orderData.itemLabel },
          userTeam: orderData.userTeam,
          playerName: orderData.playerName
        }
      );

      // Create receipt upload button
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${order.id}`)
            .setLabel('📤 Upload Receipt')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`view_transaction_${order.id}`)
            .setLabel('📋 View Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error processing manual payment:', error);
      await interaction.editReply({
        content: '❌ Error setting up manual payment. Please try again.',
        embeds: [],
        components: []
      });
    }
  },

  async handlePaymentProofSubmission(interaction, orderId) {
    try {
      // Load order to get details
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
          embeds: [],
          components: []
        });
        return;
      }

      // Send notification to commissioners about new payment submission
      try {
        const { OrderNotificationService } = require('../services/commissioner/order-notifications');
        const notificationService = new OrderNotificationService(interaction.client);
        await notificationService.notifyNewOrder(order, interaction.user);
      } catch (notificationError) {
        console.error('Error sending commissioner notification:', notificationError);
        // Continue with the flow even if notification fails
      }

      const embed = new EmbedBuilder()
        .setTitle('📤 Payment Proof Submitted')
        .setDescription(`Your payment proof has been submitted for review!`)
        .setColor(0x00ff00)
        .addFields(
          { name: '📋 Order ID', value: `\`${orderId}\``, inline: true },
          { name: '📦 Item', value: order.itemLabel, inline: true },
          { name: '💰 Amount', value: `$${order.amount}`, inline: true }
        )
        .addFields({
          name: '✅ What Happens Next',
          value: [
            '• Commissioners have been notified automatically',
            '• Your payment will be reviewed within 1-24 hours',
            '• You\'ll receive a DM when payment is approved',
            '• Use `/my-purchases` to track your order status'
          ].join('\n'),
          inline: false
        })
        .addFields({
          name: '💡 Payment Proof Tips',
          value: [
            '• Take a clear screenshot of your payment confirmation',
            '• Make sure the amount and memo code are visible',
            '• Post the screenshot in this channel',
            '• Include your order ID in the message'
          ].join('\n'),
          inline: false
        });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) Commissioner Review Required' });
      } else {
        embed.setFooter({ text: 'Commissioners have been notified • Please be patient' });
      }

      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`view_transaction_${orderId}`)
            .setLabel('📋 View Order Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });

      console.log(`✅ Payment proof submitted for order ${orderId}, commissioners notified`);
    } catch (error) {
      console.error('Error handling payment proof submission:', error);
      await interaction.editReply({
        content: '❌ Error processing payment proof submission.',
        embeds: [],
        components: []
      });
    }
  },

  async handleViewTransaction(interaction, orderId) {
    try {
      // Load order details from unified payment service
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
          embeds: [],
          components: []
        });
        return;
      }

      const statusEmoji = {
        'pending': '⏳',
        'paid': '✅',
        'fulfilled': '🎉'
      };

      const embed = new EmbedBuilder()
        .setTitle(`📋 Order Details - ${orderId}`)
        .setColor(order.status === 'fulfilled' ? 0x00ff00 : order.status === 'paid' ? 0xffa500 : 0x666666)
        .addFields(
          { name: 'Status', value: `${statusEmoji[order.status] || '❓'} ${order.status.toUpperCase()}`, inline: true },
          { name: 'Item', value: order.itemLabel, inline: true },
          { name: 'Amount', value: `$${order.amount}`, inline: true },
          { name: 'Team', value: order.teamId, inline: true },
          { name: 'Payment Method', value: order.method.toUpperCase(), inline: true },
          { name: 'Created', value: new Date(order.createdAt).toLocaleString(), inline: true }
        );

      if (order.playerName) {
        embed.addFields({ name: 'Player', value: order.playerName, inline: true });
      }

      if (order.quantity > 1) {
        embed.addFields({ name: 'Quantity', value: `${order.quantity}`, inline: true });
      }

      let nextSteps = [];
      if (order.status === 'pending') {
        nextSteps = [
          '• Complete your payment using the provided instructions',
          '• Upload proof of payment using the button below',
          '• Wait for staff verification (1-24 hours)'
        ];
      } else if (order.status === 'paid') {
        nextSteps = [
          '• Payment verified! Your order is in the fulfillment queue',
          '• Upgrades will be implemented in-game shortly',
          '• You\'ll receive confirmation when complete'
        ];
      } else if (order.status === 'fulfilled') {
        nextSteps = [
          '• Order complete! Your upgrade has been implemented',
          '• Check your team in-game to see the changes',
          '• Thank you for your purchase! 🎮'
        ];
      }

      if (nextSteps.length > 0) {
        embed.addFields({
          name: '📋 Next Steps',
          value: nextSteps.join('\n'),
          inline: false
        });
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) Order Details' });
      }

      const components = [];
      if (order.status === 'pending') {
        const row = new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(`submit_payment_${orderId}`)
              .setLabel('📤 Upload Receipt')
              .setStyle(ButtonStyle.Success)
          );
        components.push(row);
      }

      await interaction.editReply({
        embeds: [embed],
        components: components
      });
    } catch (error) {
      console.error('Error viewing transaction:', error);
      await interaction.editReply({
        content: '❌ Error loading order details.',
        embeds: [],
        components: []
      });
    }
  },

  async handleCancelPayment(interaction) {
    try {
      await interaction.editReply({
        content: '❌ Payment cancelled. You can start a new purchase anytime using `/shop buy`.',
        embeds: [],
        components: []
      });
    } catch (error) {
      console.error('Error cancelling payment:', error);
      await interaction.editReply({
        content: '❌ Error cancelling payment.',
        embeds: [],
        components: []
      });
    }
  },

  async handleModalSubmit(interaction) {
    if (!interaction.customId.startsWith('shop_player_modal_')) return;

    try {
      await interaction.deferReply({ flags: 64 }); // EPHEMERAL flag

      const itemKey = interaction.customId.replace('shop_player_modal_', '');
      const playerName = interaction.fields.getTextInputValue('player_name');
      const userId = interaction.user.id;
      const userTeam = teamService.getUserTeam(userId);
      const tier = teamService.getTeamTier(userTeam);

      if (!userTeam || !tier) {
        await interaction.editReply({
          content: '❌ You must claim a team before using the Dev Shop.',
        });
        return;
      }

      // Start payment process with player name
      await this.startPaymentProcess(interaction, itemKey, 1, playerName, tier, userTeam);
    } catch (error) {
      console.error('Error handling shop modal submit:', error);
      await interaction.editReply({
        content: '❌ An error occurred processing your purchase. Please try again.',
      });
    }
  },

  // New methods for handling orders with selected payment methods
  async processPayPalPaymentWithOrder(interaction, order, orderData) {
    try {
      const embed = new EmbedBuilder()
        .setTitle('💳 PayPal Payment')
        .setDescription('PayPal integration is being set up. Please use manual payment methods for now.')
        .setColor(0xffa500)
        .addFields(
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'Amount', value: `$${orderData.totalAmount}`, inline: true },
          { name: 'Status', value: 'Payment Method Selected', inline: true }
        );

      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`paypal_use_manual_${order.id}`)
            .setLabel('Use Manual Payment Instead')
            .setStyle(ButtonStyle.Primary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error processing PayPal payment with order:', error);
      await interaction.editReply({
        content: '❌ Error setting up PayPal payment. Please try a manual payment method.',
        embeds: [],
        components: []
      });
    }
  },

  async processManualPaymentWithOrder(interaction, order, orderData) {
    try {
      const { ShopEmbeds } = require('../utils/shop-embeds');
      
      // Create manual payment instructions
      const embed = ShopEmbeds.createManualPaymentInstructions(
        order.method.toLowerCase(),
        orderData.totalAmount,
        order.id,
        {
          item: { label: orderData.itemLabel },
          userTeam: orderData.userTeam,
          playerName: orderData.playerName
        }
      );

      // Create receipt upload button
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${order.id}`)
            .setLabel('📤 Upload Receipt')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`view_transaction_${order.id}`)
            .setLabel('📋 View Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error processing manual payment with order:', error);
      await interaction.editReply({
        content: '❌ Error setting up manual payment. Please try again.',
        embeds: [],
        components: []
      });
    }
  },

  async handlePayPalFallbackToManual(interaction, orderId) {
    try {
      // Load the order details
      const orders = loadData('orders') || [];
      const order = orders.find(o => o.id === orderId);

      if (!order) {
        await interaction.editReply({
          content: `❌ Order not found: ${orderId}`,
          embeds: [],
          components: []
        });
        return;
      }

      // Keep order method as PayPal since they want to pay via PayPal manually
      await unifiedPaymentService.updateOrderStatus(orderId, 'pending', {
        method: 'PAYPAL'
      });

      // Show manual PayPal payment instructions
      const { ShopEmbeds } = require('../utils/shop-embeds');
      
      const embed = ShopEmbeds.createManualPaymentInstructions(
        'paypal',
        order.amount,
        order.id,
        {
          item: { label: order.itemLabel },
          userTeam: order.teamId,
          playerName: order.playerName
        }
      );

      // Update embed title to indicate this is manual PayPal
      embed.setTitle('💳 PayPal Manual Payment Instructions');

      // Create receipt upload button
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${order.id}`)
            .setLabel('📤 Upload Receipt')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`view_transaction_${order.id}`)
            .setLabel('📋 View Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error handling PayPal fallback to manual:', error);
      await interaction.editReply({
        content: '❌ Error setting up PayPal manual payment. Please try again.',
        embeds: [],
        components: []
      });
    }
  },

  // Legacy methods for handling existing order updates
  async processPayPalPaymentUpdate(interaction, orderId, orderData) {
    await interaction.editReply({
      content: '⏳ Updating PayPal payment for existing order...',
      embeds: [],
      components: []
    });

    try {
      // For now, show a placeholder since PayPal integration may need additional setup
      const embed = new EmbedBuilder()
        .setTitle('💳 PayPal Payment - Order Updated')
        .setDescription('PayPal integration is being set up. Please use manual payment methods for now.')
        .setColor(0xffa500)
        .addFields(
          { name: 'Order ID', value: orderId, inline: true },
          { name: 'Amount', value: `$${orderData.totalAmount}`, inline: true },
          { name: 'Status', value: 'Payment Method Updated', inline: true }
        );

      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${orderId}`)
            .setLabel('Use Manual Payment Instead')
            .setStyle(ButtonStyle.Primary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error updating PayPal payment:', error);
      await interaction.editReply({
        content: '❌ Error updating PayPal payment. Please try a manual payment method.',
        embeds: [],
        components: []
      });
    }
  },

  async processManualPaymentUpdate(interaction, orderId, paymentMethod, orderData) {
    try {
      const { ShopEmbeds } = require('../utils/shop-embeds');
      
      // Create manual payment instructions for existing order
      const embed = ShopEmbeds.createManualPaymentInstructions(
        paymentMethod,
        orderData.totalAmount,
        orderId, // Use the order ID as memo code
        {
          item: { label: orderData.itemLabel },
          userTeam: orderData.userTeam,
          playerName: orderData.playerName
        }
      );

      // Update embed title to indicate this is an order update
      embed.setTitle(`${embed.data.title} - Order Updated`);
      
      // Create receipt upload button
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`submit_payment_${orderId}`)
            .setLabel('📤 Upload Receipt')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`view_transaction_${orderId}`)
            .setLabel('📋 View Details')
            .setStyle(ButtonStyle.Secondary)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
    } catch (error) {
      console.error('Error updating manual payment:', error);
      await interaction.editReply({
        content: '❌ Error updating manual payment. Please try again.',
        embeds: [],
        components: []
      });
    }
  }
};