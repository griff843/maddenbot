const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { loadData, saveData } = require('../services/storage');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('trade')
    .setDescription('Trade management system')
    .addSubcommand(subcommand =>
      subcommand
        .setName('submit')
        .setDescription('Submit a trade for commissioner approval')
        .addStringOption(option =>
          option
            .setName('details')
            .setDescription('Trade details (teams, players, picks, etc.)')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list')
        .setDescription('List pending trades (Commissioner only)')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('approve')
        .setDescription('Approve a trade (Commissioner only)')
        .addIntegerOption(option =>
          option
            .setName('trade_id')
            .setDescription('Trade ID to approve')
            .setRequired(true)
            .setMinValue(1)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('reject')
        .setDescription('Reject a trade (Commissioner only)')
        .addIntegerOption(option =>
          option
            .setName('trade_id')
            .setDescription('Trade ID to reject')
            .setRequired(true)
            .setMinValue(1)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for rejection')
            .setRequired(false)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // Check for commissioner permissions on admin commands
    if (['list', 'approve', 'reject'].includes(subcommand)) {
      const commissionerRoleId = config.getCommissionerRoleId();
      if (!interaction.member || !interaction.member.roles || !interaction.member.roles.cache.has(commissionerRoleId)) {
        await interaction.reply({
          content: '❌ Only commissioners can manage trades.',
          ephemeral: true
        });
        return;
      }
    }

    await interaction.deferReply({ ephemeral: subcommand !== 'submit' });

    try {
      switch (subcommand) {
        case 'submit':
          await this.handleSubmit(interaction);
          break;
        case 'list':
          await this.handleList(interaction);
          break;
        case 'approve':
          await this.handleApprove(interaction);
          break;
        case 'reject':
          await this.handleReject(interaction);
          break;
      }
    } catch (error) {
      console.error('Error in trade command:', error);
      await interaction.editReply({
        content: 'An error occurred while processing your request.',
        ephemeral: true
      });
    }
  },

  async handleSubmit(interaction) {
    const details = interaction.options.getString('details');
    const userId = interaction.user.id;

    const trades = loadData('trades') || [];
    
    const newTrade = {
      id: trades.length + 1,
      submittedBy: userId,
      details: details,
      status: 'pending',
      submittedAt: Date.now(),
      approvals: [],
      rejections: []
    };

    trades.push(newTrade);
    saveData('trades', trades);

    // Post to chat channel for commissioners to review
    const chatChannelId = config.getChannel('LG_CHAT_CHANNEL_ID');
    if (chatChannelId) {
      const channel = interaction.guild.channels.cache.get(chatChannelId);
      if (channel) {
        const embed = new EmbedBuilder()
          .setTitle('🔄 New Trade Submitted')
          .setColor(0x0099ff)
          .addFields(
            { name: 'Trade ID', value: `#${newTrade.id}`, inline: true },
            { name: 'Submitted By', value: `<@${userId}>`, inline: true },
            { name: 'Status', value: 'Pending Review', inline: true },
            { name: 'Trade Details', value: details, inline: false }
          )
          .setTimestamp();

        if (config.isTestMode()) {
          embed.setFooter({ text: '(TEST MODE)' });
        }

        const row = new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(`trade_approve_${newTrade.id}`)
              .setLabel('Approve')
              .setStyle(ButtonStyle.Success)
              .setEmoji('✅'),
            new ButtonBuilder()
              .setCustomId(`trade_reject_${newTrade.id}`)
              .setLabel('Reject')
              .setStyle(ButtonStyle.Danger)
              .setEmoji('❌')
          );

        const commissionerRole = config.getCommissionerRoleId();
        await channel.send({
          content: commissionerRole ? `<@&${commissionerRole}>` : '@Commissioners',
          embeds: [embed],
          components: [row]
        });
      }
    }

    const confirmEmbed = new EmbedBuilder()
      .setTitle('✅ Trade Submitted')
      .setColor(0x00ff00)
      .addFields(
        { name: 'Trade ID', value: `#${newTrade.id}`, inline: true },
        { name: 'Status', value: 'Pending Review', inline: true },
        { name: 'Details', value: details, inline: false }
      )
      .setDescription('Your trade has been submitted for commissioner review.')
      .setTimestamp();

    if (config.isTestMode()) {
      confirmEmbed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [confirmEmbed] });
  },

  async handleList(interaction) {
    const trades = loadData('trades') || [];
    const pendingTrades = trades.filter(t => t.status === 'pending');

    const embed = new EmbedBuilder()
      .setTitle('📋 Pending Trades')
      .setColor(0x0099ff);

    if (pendingTrades.length === 0) {
      embed.setDescription('No pending trades.');
    } else {
      embed.setDescription(`${pendingTrades.length} trade(s) pending review`);

      pendingTrades.forEach(trade => {
        const submittedDate = new Date(trade.submittedAt).toLocaleDateString();
        embed.addFields({
          name: `Trade #${trade.id}`,
          value: `**Submitted by:** <@${trade.submittedBy}>\n**Date:** ${submittedDate}\n**Details:** ${trade.details.substring(0, 200)}${trade.details.length > 200 ? '...' : ''}`,
          inline: false
        });
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    embed.setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  },

  async handleApprove(interaction) {
    const tradeId = interaction.options.getInteger('trade_id');
    const trades = loadData('trades') || [];
    
    const trade = trades.find(t => t.id === tradeId);
    if (!trade) {
      await interaction.editReply({
        content: `❌ Trade #${tradeId} not found.`,
        ephemeral: true
      });
      return;
    }

    if (trade.status !== 'pending') {
      await interaction.editReply({
        content: `❌ Trade #${tradeId} is already ${trade.status}.`,
        ephemeral: true
      });
      return;
    }

    trade.status = 'approved';
    trade.approvedBy = interaction.user.id;
    trade.approvedAt = Date.now();
    
    saveData('trades', trades);

    const embed = new EmbedBuilder()
      .setTitle('✅ Trade Approved')
      .setColor(0x00ff00)
      .addFields(
        { name: 'Trade ID', value: `#${tradeId}`, inline: true },
        { name: 'Approved By', value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Original Submitter', value: `<@${trade.submittedBy}>`, inline: true },
        { name: 'Trade Details', value: trade.details, inline: false }
      )
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });

    // Notify the submitter
    try {
      const submitter = await interaction.guild.members.fetch(trade.submittedBy);
      if (submitter) {
        const dmEmbed = new EmbedBuilder()
          .setTitle('✅ Your Trade Was Approved')
          .setColor(0x00ff00)
          .addFields(
            { name: 'Trade ID', value: `#${tradeId}`, inline: true },
            { name: 'Approved By', value: interaction.user.displayName, inline: true }
          )
          .setDescription('Your trade has been approved by the commissioners.')
          .setTimestamp();

        if (!config.isTestMode()) {
          await submitter.send({ embeds: [dmEmbed] });
        }
      }
    } catch (error) {
      console.error('Could not DM trade submitter:', error);
    }
  },

  async handleReject(interaction) {
    const tradeId = interaction.options.getInteger('trade_id');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const trades = loadData('trades') || [];
    
    const trade = trades.find(t => t.id === tradeId);
    if (!trade) {
      await interaction.editReply({
        content: `❌ Trade #${tradeId} not found.`,
        ephemeral: true
      });
      return;
    }

    if (trade.status !== 'pending') {
      await interaction.editReply({
        content: `❌ Trade #${tradeId} is already ${trade.status}.`,
        ephemeral: true
      });
      return;
    }

    trade.status = 'rejected';
    trade.rejectedBy = interaction.user.id;
    trade.rejectedAt = Date.now();
    trade.rejectionReason = reason;
    
    saveData('trades', trades);

    const embed = new EmbedBuilder()
      .setTitle('❌ Trade Rejected')
      .setColor(0xff0000)
      .addFields(
        { name: 'Trade ID', value: `#${tradeId}`, inline: true },
        { name: 'Rejected By', value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Original Submitter', value: `<@${trade.submittedBy}>`, inline: true },
        { name: 'Rejection Reason', value: reason, inline: false },
        { name: 'Trade Details', value: trade.details, inline: false }
      )
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });

    // Notify the submitter
    try {
      const submitter = await interaction.guild.members.fetch(trade.submittedBy);
      if (submitter) {
        const dmEmbed = new EmbedBuilder()
          .setTitle('❌ Your Trade Was Rejected')
          .setColor(0xff0000)
          .addFields(
            { name: 'Trade ID', value: `#${tradeId}`, inline: true },
            { name: 'Rejected By', value: interaction.user.displayName, inline: true },
            { name: 'Reason', value: reason, inline: false }
          )
          .setDescription('Your trade has been rejected by the commissioners.')
          .setTimestamp();

        if (!config.isTestMode()) {
          await submitter.send({ embeds: [dmEmbed] });
        }
      }
    } catch (error) {
      console.error('Could not DM trade submitter:', error);
    }
  }
};