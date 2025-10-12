const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../services/sqlite-storage');
const teamService = require('../services/teams');
const { DevShopLifecycleService } = require('../services/dev-shop-lifecycle');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('np-redeem')
    .setDescription('Redeem earned NP for a Madden player (goes straight to commissioner upgrade)')
    .addStringOption(opt =>
      opt
        .setName('player')
        .setDescription('Player name (free text)')
        .setRequired(true)
    )
    .addIntegerOption(opt =>
      opt
        .setName('amount')
        .setDescription('NP amount to spend')
        .setMinValue(1)
        .setRequired(true)
    )
    .addStringOption(opt =>
      opt
        .setName('upgrade_type')
        .setDescription('Upgrade type')
        .setRequired(true)
        .addChoices(
          { name: 'Overall', value: 'overall' },
          { name: 'Attribute', value: 'attribute' },
          { name: 'Ability', value: 'ability' },
          { name: 'Age', value: 'age' },
          { name: 'Other', value: 'other' }
        )
    )
    .addStringOption(opt =>
      opt
        .setName('details')
        .setDescription('Details, e.g., "BSH 85 → BSH 90" or "OVR 90 → 95"')
        .setRequired(true)
    ),

  async execute(interaction) {
    const userId = interaction.user.id;
    const playerName = interaction.options.getString('player');
    const npCost = interaction.options.getInteger('amount');
    const upgradeType = interaction.options.getString('upgrade_type');
    const details = interaction.options.getString('details');

    // Must own a team
    const teamId = teamService.getUserTeam(userId);
    if (!teamId) {
      return interaction.reply({ content: '❌ You must claim a team before redeeming NP.', ephemeral: true });
    }

    // Check balance
    const balance = db.getAvailableNP(userId);
    if (balance < npCost) {
      return interaction.reply({ content: `❌ Insufficient NP. You have ${balance} NP available.`, ephemeral: true });
    }

    // Deduct NP (with rollback safety)
    let changes;
    try {
      changes = db.spendNPAmount(userId, npCost);
    } catch (err) {
      return interaction.reply({ content: `❌ Could not deduct NP: ${err.message}`, ephemeral: true });
    }

    // Create + auto-approve NP Redemption order
    try {
      const lifecycle = new DevShopLifecycleService(interaction.client);
      const upgradeDetails = {
        upgradeType,
        details
      };
      const approvedOrder = await lifecycle.createNPRedemptionOrder({
        userId,
        teamId,
        playerName,
        npCost,
        upgradeDetails,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        interaction
      });

      const newBalance = balance - npCost;
      const orderIdStr = approvedOrder?.id ? String(approvedOrder.id) : '—';
      const embed = new EmbedBuilder()
        .setTitle('🟣 NP Redemption Submitted')
        .setDescription(`Player: **${playerName}**\nNP Spent: **${npCost}**\nNew Balance: **${newBalance} NP**`)
        .addFields(
          { name: 'Order ID', value: orderIdStr, inline: true },
          { name: 'Status', value: 'Approved (ready for commissioner)', inline: true }
        )
        .setColor(0x8e44ad)
        .setTimestamp();

      return interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      // Roll back NP deduction
      try { db.rollbackNPSpend(changes); } catch (e) {}
      console.error('[NP-REDEEM] Error:', error);
      return interaction.reply({ content: `❌ Error creating redemption: ${error.message}`, ephemeral: true });
    }
  }
};

