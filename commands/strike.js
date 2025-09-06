const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { loadData, saveData } = require('../services/storage');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('strike')
    .setDescription('Strike system management')
    .addSubcommand(subcommand =>
      subcommand
        .setName('add')
        .setDescription('Add a strike to a user (Commissioner only)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to add strike to')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for the strike')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list')
        .setDescription('List strikes for a user')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to view strikes for (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('remove')
        .setDescription('Remove a strike from a user (Commissioner only)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to remove strike from')
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName('strike_id')
            .setDescription('Strike ID to remove')
            .setRequired(true)
            .setMinValue(1)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // Check for commissioner permissions on add/remove commands
    if (['add', 'remove'].includes(subcommand)) {
      const commissionerRoleId = config.getCommissionerRoleId();
      if (!interaction.member || !interaction.member.roles || !interaction.member.roles.cache.has(commissionerRoleId)) {
        await interaction.reply({
          content: '❌ Only commissioners can add or remove strikes.',
          ephemeral: true
        });
        return;
      }
    }

    await interaction.deferReply({ ephemeral: subcommand !== 'list' });

    try {
      switch (subcommand) {
        case 'add':
          await this.handleAdd(interaction);
          break;
        case 'list':
          await this.handleList(interaction);
          break;
        case 'remove':
          await this.handleRemove(interaction);
          break;
      }
    } catch (error) {
      console.error('Error in strike command:', error);
      await interaction.editReply({
        content: 'An error occurred while processing your request.',
        ephemeral: true
      });
    }
  },

  async handleAdd(interaction) {
    const targetUser = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');

    const strikes = loadData('strikes') || {};
    if (!strikes[targetUser.id]) {
      strikes[targetUser.id] = [];
    }

    const newStrike = {
      id: strikes[targetUser.id].length + 1,
      reason: reason,
      addedBy: interaction.user.id,
      timestamp: Date.now()
    };

    strikes[targetUser.id].push(newStrike);
    saveData('strikes', strikes);

    const totalStrikes = strikes[targetUser.id].length;
    
    const embed = new EmbedBuilder()
      .setTitle('⚠️ Strike Added')
      .setColor(0xff6600)
      .addFields(
        { name: 'User', value: `<@${targetUser.id}>`, inline: true },
        { name: 'Reason', value: reason, inline: true },
        { name: 'Total Strikes', value: `${totalStrikes}`, inline: true },
        { name: 'Added By', value: `<@${interaction.user.id}>`, inline: true }
      )
      .setTimestamp();

    // Add warning for multiple strikes
    if (totalStrikes >= 3) {
      embed.setColor(0xff0000);
      embed.addFields({
        name: '🚨 Warning',
        value: 'User has 3 or more strikes and may face suspension.',
        inline: false
      });
    } else if (totalStrikes >= 2) {
      embed.addFields({
        name: '⚠️ Notice',
        value: 'User is approaching strike limit.',
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });
  },

  async handleList(interaction) {
    const targetUser = interaction.options.getUser('user') || interaction.user;
    const strikes = loadData('strikes') || {};
    const userStrikes = strikes[targetUser.id] || [];

    const embed = new EmbedBuilder()
      .setTitle(`📋 Strikes - ${targetUser.displayName || targetUser.username}`)
      .setThumbnail(targetUser.displayAvatarURL())
      .setColor(userStrikes.length === 0 ? 0x00ff00 : userStrikes.length >= 3 ? 0xff0000 : 0xff6600);

    if (userStrikes.length === 0) {
      embed.setDescription('✅ No strikes on record');
    } else {
      embed.setDescription(`**Total Strikes: ${userStrikes.length}**`);
      
      userStrikes.forEach((strike, index) => {
        const date = new Date(strike.timestamp).toLocaleDateString();
        embed.addFields({
          name: `Strike #${strike.id}`,
          value: `**Reason:** ${strike.reason}\n**Added:** ${date}\n**By:** <@${strike.addedBy}>`,
          inline: false
        });
      });

      // Add status message
      if (userStrikes.length >= 3) {
        embed.addFields({
          name: '🚨 Status',
          value: 'User has reached strike limit and may face suspension.',
          inline: false
        });
      } else if (userStrikes.length >= 2) {
        embed.addFields({
          name: '⚠️ Status',
          value: 'User is approaching strike limit.',
          inline: false
        });
      }
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    embed.setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  },

  async handleRemove(interaction) {
    const targetUser = interaction.options.getUser('user');
    const strikeId = interaction.options.getInteger('strike_id');

    const strikes = loadData('strikes') || {};
    const userStrikes = strikes[targetUser.id] || [];

    const strikeIndex = userStrikes.findIndex(s => s.id === strikeId);
    
    if (strikeIndex === -1) {
      await interaction.editReply({
        content: `❌ Strike #${strikeId} not found for ${targetUser.displayName || targetUser.username}.`,
        ephemeral: true
      });
      return;
    }

    const removedStrike = userStrikes.splice(strikeIndex, 1)[0];
    saveData('strikes', strikes);

    const embed = new EmbedBuilder()
      .setTitle('✅ Strike Removed')
      .setColor(0x00ff00)
      .addFields(
        { name: 'User', value: `<@${targetUser.id}>`, inline: true },
        { name: 'Strike Reason', value: removedStrike.reason, inline: true },
        { name: 'Remaining Strikes', value: `${userStrikes.length}`, inline: true },
        { name: 'Removed By', value: `<@${interaction.user.id}>`, inline: true }
      )
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });
  }
};