const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const StrikeService = require('../services/strike-service');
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
        .setName('clear')
        .setDescription('Clear strikes from a user (Commissioner only)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to clear strikes from')
            .setRequired(true)
        )
        .addIntegerOption(option =>
          option
            .setName('count')
            .setDescription('Number of strikes to clear (default: all)')
            .setRequired(false)
            .setMinValue(1)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // Check for commissioner permissions on add/clear commands
    if (['add', 'clear'].includes(subcommand)) {
      const commissionerRoleId = config.getCommissionerRoleId();
      if (!interaction.member || !interaction.member.roles || !interaction.member.roles.cache.has(commissionerRoleId)) {
        await interaction.reply({
          content: '❌ Only commissioners can add or clear strikes.',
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
        case 'clear':
          await this.handleClear(interaction);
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

    const result = await StrikeService.addStrike(targetUser.id, reason, interaction.user.id);
    
    const embed = new EmbedBuilder()
      .setTitle('⚠️ Strike Added')
      .setColor(result.totalStrikes >= 3 ? 0xff0000 : 0xff6600)
      .addFields(
        { name: 'User', value: `<@${targetUser.id}>`, inline: true },
        { name: 'Reason', value: reason, inline: true },
        { name: 'Total Strikes', value: `${result.totalStrikes}/3`, inline: true },
        { name: 'Added By', value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Strike ID', value: `#${result.strike.id}`, inline: true }
      )
      .setTimestamp();

    // Add warning for multiple strikes
    if (result.totalStrikes >= 3) {
      embed.addFields({
        name: '🚨 REMOVAL REQUIRED',
        value: '**Player has reached 3 strikes and should be removed from league!**',
        inline: false
      });
    } else if (result.totalStrikes === 2) {
      embed.addFields({
        name: '⚠️ Warning',
        value: 'Player is one strike away from removal.',
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });

    // Auto-notification for 3 strikes
    if (result.totalStrikes >= 3) {
      await interaction.followUp({
        content: `🚨 <@${targetUser.id}> has reached 3 strikes and should be removed from the league. Commissioner action required.`,
        ephemeral: false
      });
    }
  },

  async handleList(interaction) {
    const targetUser = interaction.options.getUser('user');

    if (targetUser) {
      // List strikes for specific user
      const userStrikes = await StrikeService.getUserStrikes(targetUser.id);
      
      if (userStrikes.length === 0) {
        return interaction.editReply({
          content: `<@${targetUser.id}> has no strikes.`
        });
      }

      const embed = new EmbedBuilder()
        .setTitle(`⚠️ Strikes - ${targetUser.displayName || targetUser.username}`)
        .setThumbnail(targetUser.displayAvatarURL())
        .setColor(userStrikes.length >= 3 ? 0xff0000 : userStrikes.length >= 2 ? 0xff6600 : 0x00ff00)
        .addFields({
          name: 'Total Strikes',
          value: `${userStrikes.length}/3`,
          inline: true
        });

      userStrikes.forEach((strike, index) => {
        const date = new Date(strike.timestamp).toLocaleDateString();
        const issuer = strike.automatic ? '🤖 SYSTEM' : `<@${strike.issuerId}>`;
        embed.addFields({
          name: `Strike #${strike.id} (${index + 1}/${userStrikes.length})`,
          value: `**Reason:** ${strike.reason}\n**Date:** ${date}\n**Issued By:** ${issuer}`,
          inline: false
        });
      });

      // Add status
      if (userStrikes.length >= 3) {
        embed.addFields({
          name: '🚨 Status',
          value: 'REMOVAL REQUIRED - 3 strikes reached',
          inline: false
        });
      } else if (userStrikes.length === 2) {
        embed.addFields({
          name: '⚠️ Status',
          value: 'WARNING - One strike away from removal',
          inline: false
        });
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({ embeds: [embed] });

    } else {
      // List all users with strikes
      const allStrikes = await StrikeService.getAllStrikes();
      
      if (Object.keys(allStrikes).length === 0) {
        return interaction.editReply({
          content: 'No players currently have strikes.'
        });
      }

      const embed = new EmbedBuilder()
        .setTitle('⚠️ All Player Strikes')
        .setColor(0xff6600);

      for (const [userId, strikes] of Object.entries(allStrikes)) {
        const strikeCount = strikes.length;
        const status = strikeCount >= 3 ? '🚨 REMOVAL' : strikeCount === 2 ? '⚠️ WARNING' : '✅ ACTIVE';
        
        embed.addFields({
          name: `<@${userId}>`,
          value: `${strikeCount}/3 strikes - ${status}`,
          inline: true
        });
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({ embeds: [embed] });
    }
  },

  async handleClear(interaction) {
    const targetUser = interaction.options.getUser('user');
    const count = interaction.options.getInteger('count');

    const result = await StrikeService.clearStrikes(targetUser.id, count, interaction.user.id);
    
    if (result.clearedCount === 0) {
      await interaction.editReply({
        content: `<@${targetUser.id}> has no strikes to clear.`
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('✅ Strikes Cleared')
      .setColor(0x00ff00)
      .addFields(
        { name: 'User', value: `<@${targetUser.id}>`, inline: true },
        { name: 'Strikes Cleared', value: `${result.clearedCount}`, inline: true },
        { name: 'Remaining Strikes', value: `${result.remainingStrikes}/3`, inline: true },
        { name: 'Cleared By', value: `<@${interaction.user.id}>`, inline: true }
      )
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });
  }
};