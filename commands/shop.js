const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { DevShopService } = require('../data/devshop');
const { TransactionManager, TRANSACTION_TYPES } = require('../data/transaction-manager');
const teamService = require('../services/teams');
const walletService = require('../services/wallet');
const { loadData, saveData } = require('../services/storage');
const config = require('../config');

const devShop = new DevShopService();
const transactionManager = new TransactionManager();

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
        ephemeral: true
      });
      return;
    }

    const tier = teamService.getTeamTier(userTeam);
    if (!tier) {
      await interaction.reply({
        content: '❌ Invalid team tier. Please contact an administrator.',
        ephemeral: true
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
        ephemeral: true
      });
    }
  },

  async handleView(interaction, tier, userTeam) {
    const availableItems = devShop.getItemsForTier(tier);
    const purchases = loadData('purchases') || [];

    if (availableItems.length === 0) {
      await interaction.editReply({
        content: `❌ No items available for your tier (${tier}).`,
        ephemeral: true
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(`🏪 Dev Shop - ${tier} Catalog`)
      .setDescription(`Your team: **${userTeam}**`)
      .setColor(0x00ff00);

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

    if (itemKey === 'no_team' || itemKey === 'invalid_tier') {
      await interaction.editReply({
        content: '❌ Please select a valid item.',
        ephemeral: true
      });
      return;
    }

    const item = devShop.getItem(itemKey);
    if (!item) {
      await interaction.editReply({
        content: '❌ Item not found.',
        ephemeral: true
      });
      return;
    }

    const purchases = loadData('purchases') || [];

    // Validate purchase
    const validation = devShop.validatePurchase(itemKey, tier, userTeam, playerName, purchases);
    if (!validation.valid) {
      await interaction.editReply({
        content: `❌ ${validation.reason}`,
        ephemeral: true
      });
      return;
    }

    // For items requiring player names (excluding NP and AGE_MINUS_1)
    const requiresPlayer = ['QB_90_XF', 'XF_95', 'SS_85', 'X_FACTOR', 'SS_ABILITIES', 'ROOKIE_SS', 'SPEED_PLUS3', 'KICKER_SS_85', 'ROUTE_TECH_OR_ONE_STEP'].includes(itemKey);
    if (requiresPlayer && !playerName) {
      await interaction.editReply({
        content: `❌ This item requires a player name. Please specify the \`player\` option.\n\nExample: \`/shop buy item:${item.label} player:John Smith\``,
        ephemeral: true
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
          ephemeral: true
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
        ephemeral: true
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
    if (!interaction.customId.startsWith('shop_')) return;

    const userId = interaction.user.id;
    const userTeam = teamService.getUserTeam(userId);
    const tier = teamService.getTeamTier(userTeam);

    if (interaction.customId === 'shop_cancel') {
      await interaction.update({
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

    if (interaction.customId === 'shop_back_to_main') {
      await this.showDevShop(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId.startsWith('shop_confirm_buy_all')) {
      await this.processBuyAll(interaction, tier, userTeam);
      return;
    }

    if (interaction.customId.startsWith('shop_confirm_')) {
      try {
        const parts = interaction.customId.split('_');
        const itemKey = parts[2];
        const quantity = parseInt(parts[3]);
        // Decode player name from base64
        const playerName = parts[4] === 'none' ? null : Buffer.from(parts[4], 'base64').toString();
        
        await this.processPurchase(interaction, itemKey, quantity, playerName, tier, userTeam);
      } catch (error) {
        console.error('Error parsing shop confirmation:', error);
        await interaction.update({
          content: '❌ An error occurred processing your purchase. Please try again.',
          embeds: [],
          components: []
        });
      }
      return;
    }
  },

  async processPurchase(interaction, itemKey, quantity, playerName, tier, userTeam) {
    const item = devShop.getItem(itemKey);
    const purchases = loadData('purchases') || [];
    
    // Re-validate
    const validation = devShop.validatePurchase(itemKey, tier, userTeam, playerName, purchases);
    if (!validation.valid) {
      await interaction.update({
        content: `❌ Purchase failed: ${validation.reason}`,
        embeds: [],
        components: []
      });
      return;
    }

    // Create transaction instead of immediate purchase
    const transaction = await transactionManager.createTransaction({
      userId: interaction.user.id,
      username: interaction.user.username,
      type: TRANSACTION_TYPES.DEV_SHOP_ITEM,
      itemKey: itemKey,
      itemLabel: item.label,
      price: item.price * quantity,
      quantity: quantity,
      teamId: userTeam,
      playerName: playerName
    });

    const embed = new EmbedBuilder()
      .setTitle('⏳ Transaction Created!')
      .setDescription('Your purchase has been recorded and is awaiting payment verification.')
      .setColor(0xffa500)
      .addFields(
        { name: 'Transaction ID', value: transaction.id.slice(0, 8), inline: true },
        { name: 'Item', value: item.label, inline: true },
        { name: 'Price', value: `$${transaction.price}`, inline: true },
        { name: 'Team', value: userTeam, inline: true }
      );

    if (playerName) {
      embed.addFields({ name: 'Player', value: playerName, inline: true });
    }

    if (quantity > 1) {
      embed.addFields({ name: 'Quantity', value: `${quantity}`, inline: true });
    }

    embed.addFields(
      {
        name: 'Next Steps',
        value: '1. Submit payment proof using the button below\n2. Wait for commissioner verification\n3. Your upgrade will be implemented in-game',
        inline: false
      },
      {
        name: 'Track Progress',
        value: 'Use `/my-purchases` to check your transaction status',
        inline: false
      }
    );

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    // Add payment submission button
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`submit_payment_${transaction.id}`)
          .setLabel('💳 Submit Payment Proof')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`view_transaction_${transaction.id}`)
          .setLabel('📋 View Details')
          .setStyle(ButtonStyle.Secondary)
      );

    await interaction.update({
      embeds: [embed],
      components: [row]
    });
  },

  async processBuyAll(interaction, tier, userTeam) {
    const purchases = loadData('purchases') || [];
    const buyAllData = devShop.calculateBuyAllPrice(tier, userTeam, purchases);

    if (buyAllData.items.length === 0) {
      await interaction.update({
        content: '❌ No items available to purchase.',
        embeds: [],
        components: []
      });
      return;
    }

    // Create transaction for buy-all package
    const transaction = await transactionManager.createTransaction({
      userId: interaction.user.id,
      username: interaction.user.username,
      type: TRANSACTION_TYPES.DEV_SHOP_ITEM,
      itemKey: 'BUY_ALL_PACKAGE',
      itemLabel: `${tier} Buy All Package (25% off)`,
      price: buyAllData.discountedPrice,
      quantity: buyAllData.items.length,
      teamId: userTeam,
      playerName: null,
      // Store the individual items in previousData for implementation reference
      previousData: {
        originalPrice: buyAllData.originalPrice,
        savings: buyAllData.savings,
        items: buyAllData.items
      }
    });

    const embed = new EmbedBuilder()
      .setTitle('⏳ Buy All Transaction Created!')
      .setDescription('Your buy-all purchase has been recorded and is awaiting payment verification.')
      .setColor(0xffa500)
      .addFields(
        { name: 'Transaction ID', value: transaction.id.slice(0, 8), inline: true },
        { name: 'Total Price', value: `$${buyAllData.discountedPrice}`, inline: true },
        { name: 'You Save', value: `$${buyAllData.savings}`, inline: true },
        { name: 'Items Included', value: `${buyAllData.items.length} items`, inline: true }
      );

    const itemsList = buyAllData.items.map(item => 
      `• ${item.label} x${item.quantity}`
    ).join('\n');

    embed.addFields({
      name: 'Package Contents',
      value: itemsList,
      inline: false
    });

    embed.addFields(
      {
        name: 'Next Steps',
        value: '1. Submit payment proof using the button below\n2. Wait for commissioner verification\n3. All upgrades will be implemented in-game',
        inline: false
      },
      {
        name: 'Track Progress',
        value: 'Use `/my-purchases` to check your transaction status',
        inline: false
      }
    );

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    // Add payment submission button
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`submit_payment_${transaction.id}`)
          .setLabel('💳 Submit Payment Proof')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`view_transaction_${transaction.id}`)
          .setLabel('📋 View Details')
          .setStyle(ButtonStyle.Secondary)
      );

    await interaction.update({
      embeds: [embed],
      components: [row]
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

    await interaction.update({
      embeds: [embed],
      components: [row]
    });
  }
};