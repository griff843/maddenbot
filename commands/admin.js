const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');
const { DevShopService, DEVSHOP_CATALOG } = require('../data/devshop');
const teamListService = require('../services/teamListService');
const teamService = require('../services/teams');
const { TeamFulfillmentService } = require('../services/team-fulfillment');
const { executeWithSafety, safeDeferReply, validateContext, safeReply } = require('../utils/interaction');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Administrator commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('set-channels')
        .setDescription('Set configurable channel IDs')
        .addChannelOption(option =>
          option
            .setName('tier1-bidding')
            .setDescription('Channel for Tier 1 bidding threads')
            .setRequired(false)
        )
        .addChannelOption(option =>
          option
            .setName('bid-wars')
            .setDescription('Channel for general bid war threads')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('dashboard')
        .setDescription('View commissioner dashboard with pending approvals and stats')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('post-shop')
        .setDescription('Post or refresh the Dev Shop overview embed')
        .addChannelOption(option =>
          option
            .setName('channel')
            .setDescription('Channel to post in (default: dev shop channel)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('config')
        .setDescription('View current bot configuration')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('refresh-teams')
        .setDescription('Refresh the team list display in the team list channel')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('league-info')
        .setDescription('Send league sign-in information to team owners')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('Specific user to send to (optional - sends to all if not provided)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('unassign-team')
        .setDescription('Remove a team from a user (for when players quit/get kicked)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to remove team from')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for unassigning the team')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('cancel-claim')
        .setDescription('Cancel any user\'s pending team claim')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User whose claim to cancel')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to cancel claim for')
            .setRequired(false)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for canceling the claim')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('cleanup-orders')
        .setDescription('Clean up duplicate orders and pending claims')
        .addBooleanOption(option =>
          option
            .setName('dry-run')
            .setDescription('Show what would be cleaned without making changes')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('force-clear-bids')
        .setDescription('Force clear all active bid wars')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Specific team to clear (leave empty for all)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('force-clear-claims')
        .setDescription('Force clear all pending claims')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('Specific user to clear (leave empty for all)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('reverse-devshop')
        .setDescription('Reverse/cancel a dev shop purchase')
        .addStringOption(option =>
          option
            .setName('order-id')
            .setDescription('The order ID to reverse (e.g., ORDER-ABC123)')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('system-status')
        .setDescription('Show complete system status (claims, bids, orders)')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('reset-team-status')
        .setDescription('Reset a team to available status')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to reset')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('assist-claim')
        .setDescription('Help a user claim a team (for non-tech-savvy users)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User you are helping to claim a team')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to claim for the user')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for assistance (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('assist-bid')
        .setDescription('Help a user place a bid in an active bid war')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to place bid for')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team to bid on')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addIntegerOption(option =>
          option
            .setName('amount')
            .setDescription('Bid amount in dollars')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(500)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for assistance (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('assist-challenge')
        .setDescription('Help a user challenge/start a bid war for a team')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to start challenge for')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team to challenge for')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for assistance (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('assign-team')
        .setDescription('Assign a team to a specific user (override any existing ownership)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to assign the team to')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to assign')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for manual assignment (optional)')
            .setRequired(false)
        )
    ),

  async execute(interaction) {
    const commissionerRoleId = config.getCommissionerRoleId();

    // Temporary bypass for testing - remove this in production
    const isOwner = interaction.user.id === '471717996856082442' || interaction.user.id === '233696120825724938';

    await executeWithSafety(interaction, async (interaction) => {
      // Check permissions
      if (!isOwner && (!interaction.member.roles || !interaction.member.roles.cache.has(commissionerRoleId))) {
        await interaction.editReply({
          content: '❌ Only commissioners can use admin commands.'
        });
        return;
      }
      const subcommand = interaction.options.getSubcommand();
      
      switch (subcommand) {
        case 'set-channels':
          await this.handleSetChannels(interaction);
          break;
        case 'dashboard':
          await this.handleDashboard(interaction);
          break;
        case 'post-shop':
          await this.handlePostShop(interaction);
          break;
        case 'config':
          await this.handleConfig(interaction);
          break;
        case 'refresh-teams':
          await this.handleRefreshTeams(interaction);
          break;
        case 'unassign-team':
          await this.handleUnassignTeam(interaction);
          break;
        case 'assign-team':
          await this.handleAssignTeam(interaction);
          break;
        case 'cancel-claim':
          await this.handleCancelClaim(interaction);
          break;
        case 'cleanup-orders':
          await this.handleCleanupOrders(interaction);
          break;
        case 'force-clear-bids':
          await this.handleForceClearBids(interaction);
          break;
        case 'force-clear-claims':
          await this.handleForceClearClaims(interaction);
          break;
        case 'reverse-devshop':
          await this.handleReverseDevShop(interaction);
          break;
        case 'system-status':
          await this.handleSystemStatus(interaction);
          break;
        case 'reset-team-status':
          await this.handleResetTeamStatus(interaction);
          break;
        case 'assist-claim':
          await this.handleAssistClaim(interaction);
          break;
        case 'assist-bid':
          await this.handleAssistBid(interaction);
          break;
        case 'assist-challenge':
          await this.handleAssistChallenge(interaction);
          break;
        case 'league-info':
          await this.handleLeagueInfo(interaction);
          break;
      }
    }, {
      requirements: {
        requireGuild: true,
        requireMember: true
      },
      ephemeral: true
    });
  },

  async autocomplete(interaction) {
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'assist-claim' || subcommand === 'assist-bid' || subcommand === 'assist-challenge') {
      const focusedValue = interaction.options.getFocused();
      const teamService = require('../services/teams');
      const allTeams = teamService.getAllTeamsWithStatus();

      const availableTeams = [];
      for (const team of allTeams) {
        if (team.status === 'available') {
          availableTeams.push({ name: team.name, value: team.name });
        }
      }

      const filtered = availableTeams.filter(team =>
        team.name.toLowerCase().includes(focusedValue.toLowerCase())
      ).slice(0, 25); // Discord limits to 25 choices

      await interaction.respond(filtered);
    }
  },

  async handleSetChannels(interaction) {
    const tier1BiddingChannel = interaction.options.getChannel('tier1-bidding');
    const bidWarsChannel = interaction.options.getChannel('bid-wars');

    if (!tier1BiddingChannel && !bidWarsChannel) {
      await interaction.editReply({
        content: '❌ Please specify at least one channel to set.',
        ephemeral: true
      });
      return;
    }

    const updated = [];

    if (tier1BiddingChannel) {
      config.setChannel('TIER1_BIDDING_CHANNEL_ID', tier1BiddingChannel.id);
      updated.push(`Tier 1 Bidding: <#${tier1BiddingChannel.id}>`);
    }

    if (bidWarsChannel) {
      config.setChannel('BID_WARS_CHANNEL_ID', bidWarsChannel.id);
      updated.push(`Bid Wars: <#${bidWarsChannel.id}>`);
    }

    const embed = new EmbedBuilder()
      .setTitle('✅ Channels Updated')
      .setDescription('The following channels have been configured:')
      .addFields({
        name: 'Updated Channels',
        value: updated.join('\n'),
        inline: false
      })
      .setColor(0x00ff00)
      .setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });
  },

  async handlePostShop(interaction) {
    const targetChannel = interaction.options.getChannel('channel');
    const channelId = targetChannel?.id || config.getChannel('DEV_SHOP_CHANNEL_ID');

    if (!channelId) {
      await interaction.editReply({
        content: '❌ No dev shop channel configured. Please specify a channel or set the DEV_SHOP_CHANNEL_ID environment variable.',
        ephemeral: true
      });
      return;
    }

    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel) {
      await interaction.editReply({
        content: '❌ Channel not found.',
        ephemeral: true
      });
      return;
    }

    // Use the new Dev Shop Portal system
    if (!global.devShopPortal) {
      await interaction.editReply({
        content: '❌ Dev Shop Portal is not initialized.',
        ephemeral: true
      });
      return;
    }

    // Get the portal embed and components
    const { embed, components } = await global.devShopPortal.createPortalEmbed(interaction.guild);

    try {
      // Check for existing dev shop message and update it
      const messages = await channel.messages.fetch({ limit: 20 });
      const existingMessage = messages.find(m => 
        m.author.id === interaction.guild.client.user.id && 
        m.embeds.length > 0 && 
        m.embeds[0].title?.includes('Dev Shop')
      );

      if (existingMessage) {
        await existingMessage.edit({
          embeds: [embed],
          components: components
        });
        await interaction.editReply({
          content: `✅ Dev Shop Portal updated in <#${channelId}>`,
          ephemeral: true
        });
      } else {
        await channel.send({
          embeds: [embed],
          components: components
        });
        await interaction.editReply({
          content: `✅ Dev Shop Portal posted in <#${channelId}>`,
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('Error posting dev shop:', error);
      await interaction.editReply({
        content: '❌ Failed to post dev shop overview. Check bot permissions.',
        ephemeral: true
      });
    }
  },

  async handleConfig(interaction) {
    const embed = new EmbedBuilder()
      .setTitle('⚙️ Bot Configuration')
      .setColor(0x0099ff);

    // Environment info
    embed.addFields({
      name: '🔧 Environment',
      value: `Test Mode: ${config.isTestMode() ? '✅ Enabled' : '❌ Disabled'}`,
      inline: false
    });

    // Channel configuration
    const channels = [
      { name: 'Rules', key: 'LG_RULES_CHANNEL_ID' },
      { name: 'Chat', key: 'LG_CHAT_CHANNEL_ID' },
      { name: 'Dev Shop', key: 'DEV_SHOP_CHANNEL_ID' },
      { name: 'Receipts', key: 'RECEIPTS_CHANNEL_ID' },
      { name: 'Pot Totals', key: 'POT_TOTALS_CHANNEL_ID' },
      { name: 'Team Tier', key: 'TEAM_TIER_CHANNEL_ID' },
      { name: 'Team List', key: 'TEAM_LIST_CHANNEL_ID' },
      { name: 'Tier 1 Bidding', key: 'TIER1_BIDDING_CHANNEL_ID' },
      { name: 'Bid Wars', key: 'BID_WARS_CHANNEL_ID' }
    ];

    const channelList = channels.map(channel => {
      const id = config.getChannel(channel.key);
      return `• **${channel.name}**: ${id ? `<#${id}>` : '❌ Not set'}`;
    }).join('\n');

    embed.addFields({
      name: '📺 Channels',
      value: channelList,
      inline: false
    });

    // Role configuration
    const commissionerRoleId = config.getCommissionerRoleId();
    embed.addFields({
      name: '👑 Roles',
      value: `• **Commissioner**: ${commissionerRoleId ? `<@&${commissionerRoleId}>` : '❌ Not set'}`,
      inline: false
    });

    embed.setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  },

  async handleRefreshTeams(interaction) {
    try {
      const success = await teamListService.scheduleRefresh(interaction.guild);
      
      if (success) {
        const embed = new EmbedBuilder()
          .setTitle('✅ Team List Refreshed')
          .setDescription('The team list display has been updated with current availability.')
          .setColor(0x00ff00)
          .setTimestamp();

        if (config.isTestMode()) {
          embed.setFooter({ text: '(TEST MODE)' });
        }

        await interaction.editReply({ embeds: [embed] });
      } else {
        await interaction.editReply({
          content: '❌ Failed to refresh team list. Check that the TEAM_LIST_CHANNEL_ID is configured and the bot has permissions.',
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('Error refreshing team list:', error);
      await interaction.editReply({
        content: '❌ An error occurred while refreshing the team list.',
        ephemeral: true
      });
    }
  },

  async handleUnassignTeam(interaction) {
    const targetUser = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';

    try {
      // Get current team ownership
      const userTeam = teamService.getUserTeam(targetUser.id);
      
      if (!userTeam) {
        await interaction.editReply({
          content: `❌ <@${targetUser.id}> doesn't currently own any team.`,
          ephemeral: true
        });
        return;
      }

      // Remove team from user
      const success = await teamService.unassignTeam(targetUser.id, interaction.guild);
      
      if (success) {
        // Create confirmation embed
        const embed = new EmbedBuilder()
          .setTitle('✅ Team Unassigned')
          .setColor(0x00ff00)
          .addFields(
            { name: 'User', value: `<@${targetUser.id}>`, inline: true },
            { name: 'Team Removed', value: userTeam, inline: true },
            { name: 'Reason', value: reason, inline: false },
            { name: 'Admin', value: `<@${interaction.user.id}>`, inline: true }
          )
          .setTimestamp();

        if (config.isTestMode()) {
          embed.setFooter({ text: '(TEST MODE)' });
        }

        await interaction.editReply({ embeds: [embed] });

        // Log to chat channel
        const chatChannelId = config.getChannel('LG_CHAT_CHANNEL_ID');
        if (chatChannelId) {
          const channel = interaction.guild.channels.cache.get(chatChannelId);
          if (channel) {
            const logEmbed = new EmbedBuilder()
              .setTitle('⚠️ Team Unassigned by Admin')
              .setColor(0xff9900)
              .addFields(
                { name: 'User', value: `<@${targetUser.id}>`, inline: true },
                { name: 'Team', value: userTeam, inline: true },
                { name: 'Admin', value: `<@${interaction.user.id}>`, inline: true },
                { name: 'Reason', value: reason, inline: false }
              )
              .setTimestamp();

            if (config.isTestMode()) {
              logEmbed.setFooter({ text: '(TEST MODE)' });
            }

            await channel.send({ embeds: [logEmbed] });
          }
        }

        // Refresh team list
        await teamListService.scheduleRefresh(interaction.guild);
        
      } else {
        await interaction.editReply({
          content: `❌ Failed to unassign team from <@${targetUser.id}>. Please try again.`,
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('Error unassigning team:', error);
      await interaction.editReply({
        content: '❌ An error occurred while unassigning the team.',
        ephemeral: true
      });
    }
  },

  async handleAssignTeam(interaction) {
    const targetUser = interaction.options.getUser('user');
    const teamName = interaction.options.getString('team');
    const reason = interaction.options.getString('reason') || 'Admin assignment';

    try {
      // Load teams data to validate team exists
      const { teams } = require('../data/teams');
      const allTeams = [...teams.T1, ...teams.T2, ...teams.T3, ...teams.T4];

      if (!allTeams.includes(teamName)) {
        await interaction.editReply({
          content: `❌ Team "${teamName}" not found. Please check the team name and try again.`,
          ephemeral: true
        });
        return;
      }

      // Check if user already owns a team
      const currentUserTeam = teamService.getUserTeam(targetUser.id);
      if (currentUserTeam) {
        await interaction.editReply({
          content: `❌ <@${targetUser.id}> already owns **${currentUserTeam}**. Use unassign-team first to remove their current team.`,
          ephemeral: true
        });
        return;
      }

      // Check if team is already owned
      const teamOwnership = teamService.getTeamOwnership();
      const currentOwner = teamOwnership[teamName]?.ownerId;
      if (currentOwner) {
        await interaction.editReply({
          content: `❌ **${teamName}** is already owned by <@${currentOwner}>. Use unassign-team first to remove the current owner.`,
          ephemeral: true
        });
        return;
      }

      // Get team tier for display
      const tier = teamService.getTeamTier(teamName);

      // Assign team using claimTeam function (which handles the assignment logic)
      const result = await teamService.claimTeam(targetUser.id, teamName, interaction.guild);

      if (result.success) {
        // Create confirmation embed
        const embed = new EmbedBuilder()
          .setTitle('✅ Team Assigned')
          .setColor(0x00ff00)
          .addFields(
            { name: 'User', value: `<@${targetUser.id}>`, inline: true },
            { name: 'Team Assigned', value: teamName, inline: true },
            { name: 'Tier', value: tier, inline: true },
            { name: 'Reason', value: reason, inline: false },
            { name: 'Admin', value: `<@${interaction.user.id}>`, inline: true }
          )
          .setTimestamp();

        if (config.isTestMode()) {
          embed.setFooter({ text: '(TEST MODE)' });
        }

        await interaction.editReply({ embeds: [embed] });

        // Log to chat channel
        const chatChannelId = config.getChannel('LG_CHAT_CHANNEL_ID');
        if (chatChannelId) {
          const channel = interaction.guild.channels.cache.get(chatChannelId);
          if (channel) {
            const logEmbed = new EmbedBuilder()
              .setTitle('📋 Team Assigned by Admin')
              .setColor(0x00ff00)
              .addFields(
                { name: 'User', value: `<@${targetUser.id}>`, inline: true },
                { name: 'Team', value: teamName, inline: true },
                { name: 'Admin', value: `<@${interaction.user.id}>`, inline: true },
                { name: 'Reason', value: reason, inline: false }
              )
              .setTimestamp();

            if (config.isTestMode()) {
              logEmbed.setFooter({ text: '(TEST MODE)' });
            }

            await channel.send({ embeds: [logEmbed] });
          }
        }

        // Refresh team list
        await teamListService.scheduleRefresh(interaction.guild);

      } else {
        await interaction.editReply({
          content: `❌ Failed to assign **${teamName}** to <@${targetUser.id}>. Please try again.`,
          ephemeral: true
        });
      }

    } catch (error) {
      console.error('Error assigning team:', error);
      await interaction.editReply({
        content: '❌ An error occurred while assigning the team.',
        ephemeral: true
      });
    }
  },

  async handleLeagueInfo(interaction) {
    try {
      const fulfillmentService = new TeamFulfillmentService();

      // Send league sign-in info to ALL current team owners
      const result = await fulfillmentService.sendLeagueSignInInfo(interaction.guild);

      let responseMessage = '';

      if (result.sent.length > 0) {
        responseMessage += `✅ **Successfully sent league sign-in information to ${result.sent.length} team owners:**\n`;
        result.sent.forEach(user => {
          responseMessage += `• <@${user.userId}> (${user.teamName})\n`;
        });
      }

      if (result.failed.length > 0) {
        responseMessage += `\n❌ **Failed to send to ${result.failed.length} users:**\n`;
        result.failed.forEach(user => {
          responseMessage += `• <@${user.userId}> (${user.teamName}): ${user.error}\n`;
        });
      }

      if (result.total === 0) {
        responseMessage = '❌ No team owners found to send league information to.';
      }

      responseMessage += `\n📊 **Summary:** ${result.sent.length}/${result.total} sent successfully`;

      await interaction.editReply({
        content: responseMessage,
        ephemeral: true
      });

    } catch (error) {
      console.error('Error sending league sign-in info:', error);
      await interaction.editReply({
        content: '❌ An error occurred while sending league sign-in information.',
        ephemeral: true
      });
    }
  },

  // Button interaction handlers for dev shop buttons
  async handleDevShopButton(interaction) {
    if (!interaction.customId.startsWith('devshop_')) return;

    const deferred = await safeDeferReply(interaction, { ephemeral: true });
    if (!deferred) return;
    
    try {
      const action = interaction.customId.split('_')[1];

      if (action === 'view_catalog') {
        // Trigger shop view command
        const shopCommand = require('./shop');
        
        // Mock the options for shop view
        const mockInteraction = {
          ...interaction,
          options: {
            getSubcommand: () => 'view'
          }
        };

        try {
          await shopCommand.execute(mockInteraction);
        } catch (error) {
          await interaction.editReply({
            content: '❌ Please use `/shop view` to see your catalog.'
          });
        }
      } else if (action === 'check_limits') {
        await this.showTierAllowances(interaction);
      } else {
        await interaction.editReply({
          content: `Use \`/shop ${action.replace('_', '-')}\` to access this feature.`
        });
      }
    } catch (error) {
      console.error('Error in dev shop button handler:', error);
      await interaction.editReply({
        content: 'An error occurred while processing this button interaction.'
      });
    }
  },

  async showTierAllowances(interaction) {
    const embed = new EmbedBuilder()
      .setTitle('📊 Tier Upgrade Allowances')
      .setDescription('Maximum upgrades allowed per tier each season')
      .setColor(0x0099ff);

    // Create tier allowance display
    const tierData = {
      'T1 (Premium Teams)': [
        '• 85 Superstar: **1**',
        '• Route Tech/One Step: **1**', 
        '• X-Factor: **1**',
        '• 2 SS Abilities: **1**',
        '• Rookie Superstar: **1**',
        '• Normal Progression: **10 points**',
        '• Kicker 85 SS: **1**',
        '• Age Reduction: **20 years**',
        '• 95 X-Factor: **0** ❌'
      ],
      'T2 (Competitive Teams)': [
        '• 85 Superstar: **1**',
        '• Route Tech/One Step: **1**',
        '• X-Factor: **1**',
        '• 2 SS Abilities: **1**',
        '• Rookie Superstar: **1**',
        '• Normal Progression: **15 points**',
        '• Kicker 85 SS: **1**',
        '• Age Reduction: **20 years**',
        '• 95 X-Factor: **1**'
      ],
      'T3 (Solid Teams)': [
        '• 85 Superstar: **2**',
        '• Route Tech/One Step: **1**',
        '• X-Factor: **2**',
        '• 2 SS Abilities: **1**',
        '• Rookie Superstar: **1**',
        '• Normal Progression: **20 points**',
        '• Kicker 85 SS: **1**',
        '• Age Reduction: **20 years**',
        '• 95 X-Factor: **1**'
      ],
      'T4 (Development Teams)': [
        '• 85 Superstar: **2**',
        '• Route Tech/One Step: **1**',
        '• X-Factor: **2**',
        '• 2 SS Abilities: **1**',
        '• Rookie Superstar: **1**',
        '• Normal Progression: **25 points**',
        '• Kicker 85 SS: **1**',
        '• Age Reduction: **20 years**',
        '• 95 X-Factor: **2**'
      ]
    };

    Object.entries(tierData).forEach(([tierName, items]) => {
      embed.addFields({
        name: tierName,
        value: items.join('\n'),
        inline: true
      });
    });

    // Add universal items (available to all tiers)
    embed.addFields({
      name: '🌟 Universal Items (All Tiers)',
      value: '• QB Package (90 OVR + X-Factor): **1 per team per season**\n• +3 Speed: **2 players max per team**',
      inline: false
    });

    embed.addFields({
      name: '💡 Tips',
      value: '• Use `/shop view` to see your specific catalog\n• Unused allowances don\'t carry over to next season\n• Buy All package gives 25% discount on remaining items',
      inline: false
    });

    embed.setFooter({ text: 'Allowances reset each season' });
    embed.setTimestamp();

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Allowances reset each season' });
    }

    await interaction.editReply({ embeds: [embed] });
  },

  /**
   * Commissioner dashboard with pending approvals and system stats
   */
  async handleDashboard(interaction) {
    const { loadData } = require('../services/storage');
    const walletService = require('../services/wallet');
    
    try {
      // Get pending orders
      const orders = loadData('orders') || [];
      const pendingOrders = orders.filter(order => order.status === 'pending');
      
      // Get recent activity
      const recentOrders = orders.slice(-5).reverse();
      
      // Get prize pool info
      const prizePoolTotal = walletService.getPrizePoolTotal();
      const recentContributions = walletService.getRecentContributions(3);
      
      // Get team stats
      const teams = loadData('teams') || {};
      const totalTeams = Object.keys(teams).length;
      
      // Get user stats
      const users = loadData('users') || {};
      const totalUsers = Object.keys(users).length;
      
      const embed = new EmbedBuilder()
        .setTitle('📊 Commissioner Dashboard')
        .setColor(0x00FF00)
        .setTimestamp();
      
      // System stats
      embed.addFields({
        name: '📈 System Stats',
        value: `👥 Total Users: ${totalUsers}\n🏈 Teams Owned: ${totalTeams}\n💰 Prize Pool: $${prizePoolTotal}`,
        inline: true
      });
      
      // Pending orders
      if (pendingOrders.length > 0) {
        const pendingText = pendingOrders
          .slice(0, 5)
          .map(order => {
            const amount = order.totalAmount || order.amount || 0;
            return `${order.id}: $${amount} - ${order.description || 'Unknown'}`;
          })
          .join('\n');
        
        embed.addFields({
          name: `⏳ Pending Orders (${pendingOrders.length})`,
          value: pendingText || 'None',
          inline: false
        });
      } else {
        embed.addFields({
          name: '✅ Pending Orders',
          value: 'No pending orders',
          inline: false
        });
      }
      
      // Recent activity
      if (recentOrders.length > 0) {
        const recentText = recentOrders
          .map(order => {
            const status = order.status === 'fulfilled' ? '✅' : 
                         order.status === 'paid' ? '💳' : 
                         order.status === 'pending' ? '⏳' : '❓';
            const amount = order.totalAmount || order.amount || 0;
            return `${status} $${amount} - ${order.description || 'Unknown'}`;
          })
          .join('\n');
        
        embed.addFields({
          name: '🕐 Recent Orders',
          value: recentText,
          inline: false
        });
      }
      
      // Recent contributions
      if (recentContributions.length > 0) {
        const contribText = recentContributions
          .map(contrib => `<@${contrib.userId}>: $${contrib.amount} (${contrib.reason})`)
          .join('\n');
        
        embed.addFields({
          name: '💰 Recent Contributions',
          value: contribText,
          inline: false
        });
      }
      
      // Quick actions buttons
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId('admin_refresh_dashboard')
            .setLabel('Refresh')
            .setStyle(ButtonStyle.Secondary)
            .setEmoji('🔄'),
          new ButtonBuilder()
            .setCustomId('admin_backup_now')
            .setLabel('Create Backup')
            .setStyle(ButtonStyle.Primary)
            .setEmoji('💾')
        );
      
      await interaction.editReply({
        embeds: [embed],
        components: [row],
        ephemeral: true
      });
      
    } catch (error) {
      console.error('Error generating dashboard:', error);
      await interaction.editReply({
        content: '❌ Failed to generate dashboard. Please try again.'
      });
    }
  },

  async handleCancelClaim(interaction) {
    const targetUser = interaction.options.getUser('user');
    const teamName = interaction.options.getString('team');
    const reason = interaction.options.getString('reason') || 'Commissioner cancellation';

    try {
      const { PaymentApprovalService } = require('../services/payment-approval');
      const { UnifiedPaymentService } = require('../services/payments/unified-payment-service');
      const TeamClaimManager = require('../services/team-claim-manager');
      const approvalService = new PaymentApprovalService();
      const paymentService = new UnifiedPaymentService();
      
      // Find user's pending claims/orders in unified system
      const userOrders = await paymentService.getUserOrders(targetUser.id);
      const pendingTeamClaims = userOrders.filter(o => 
        o.type === 'team_claim' && 
        o.status === 'pending' &&
        (!teamName || o.teamId.toLowerCase() === teamName.toLowerCase())
      );
      
      const pendingApprovals = approvalService.getPendingApprovals().filter(a => 
        a.userId === targetUser.id &&
        a.itemType === 'team_claim' &&
        (!teamName || a.teamId?.toLowerCase() === teamName.toLowerCase())
      );
      
      // Check TeamClaimManager for pending claims (legacy system)
      const teamClaimManagerClaims = [];
      if (teamName) {
        // Check specific team
        const pendingClaim = TeamClaimManager.getPendingClaimByTeam(teamName);
        if (pendingClaim && pendingClaim.userId === targetUser.id) {
          teamClaimManagerClaims.push(pendingClaim);
        }
      } else {
        // Check all user's pending claims
        const userPendingClaim = TeamClaimManager.getUserPendingClaim(targetUser.id);
        if (userPendingClaim) {
          teamClaimManagerClaims.push(userPendingClaim);
        }
      }
      
      const totalPendingItems = pendingTeamClaims.length + pendingApprovals.length + teamClaimManagerClaims.length;
      
      if (totalPendingItems === 0) {
        await safeReply(interaction, {
          content: `❌ No pending team claims found for <@${targetUser.id}>${teamName ? ` for team ${teamName}` : ''}`,
          ephemeral: true
        });
        return;
      }
      
      let cancelledCount = 0;
      
      // Cancel pending orders
      for (const order of pendingTeamClaims) {
        await paymentService.updateOrderStatus(order.id, 'cancelled', {
          reason: reason,
          cancelledBy: interaction.user.id
        });
        cancelledCount++;
      }
      
      // Cancel pending approvals
      for (const approval of pendingApprovals) {
        await approvalService.handleApproval(approval.id, 'rejected', interaction.user.id, 
          interaction.user.displayName || interaction.user.username);
        cancelledCount++;
      }
      
      // Cancel TeamClaimManager pending claims
      for (const claim of teamClaimManagerClaims) {
        const success = TeamClaimManager.cancelClaim(claim.id, interaction.guild);
        if (success) {
          cancelledCount++;
          console.log(`🏈 Cancelled TeamClaimManager claim ${claim.id} for ${claim.teamName} by admin ${interaction.user.id}`);
        }
      }
      
      // Legacy cleanup (keeping for any missed edge cases)
      if (teamName) {
        const { loadData, saveData } = require('../services/storage');
        const pendingClaims = loadData('pending-claims') || {};
        
        const claimKeys = Object.keys(pendingClaims).filter(key => {
          const claim = pendingClaims[key];
          return claim.userId === targetUser.id && claim.teamName.toLowerCase() === teamName.toLowerCase();
        });
        
        claimKeys.forEach(key => delete pendingClaims[key]);
        if (claimKeys.length > 0) {
          saveData('pending-claims', pendingClaims);
          console.log(`🧹 Legacy cleanup: removed ${claimKeys.length} claims from pending-claims.json`);
        }
      }
      
      const embed = new EmbedBuilder()
        .setTitle('✅ Claim Cancelled')
        .setColor(0x00ff00)
        .addFields(
          { name: '👤 User', value: `<@${targetUser.id}>`, inline: true },
          { name: '🏈 Team', value: teamName || 'All teams', inline: true },
          { name: '📋 Cancelled Items', value: `${cancelledCount} orders/approvals`, inline: true },
          { name: '📝 Reason', value: reason, inline: false },
          { name: '👑 Cancelled By', value: interaction.user.displayName || interaction.user.username, inline: true }
        )
        .setTimestamp();
      
      await safeReply(interaction, {
        embeds: [embed],
        ephemeral: true
      });
      
      console.log(`🏈 Commissioner ${interaction.user.id} cancelled claim for ${targetUser.id} - ${teamName || 'all teams'}: ${reason}`);
      
    } catch (error) {
      console.error('Error cancelling claim:', error);
      await safeReply(interaction, {
        content: '❌ Failed to cancel claim. Please try again.',
        ephemeral: true
      });
    }
  },

  async handleCleanupOrders(interaction) {
    const dryRun = interaction.options.getBoolean('dry-run') || false;
    
    try {
      const { PaymentApprovalService } = require('../services/payment-approval');
      const { UnifiedPaymentService } = require('../services/payments/unified-payment-service');
      const approvalService = new PaymentApprovalService();
      const paymentService = new UnifiedPaymentService();
      
      if (dryRun) {
        // Analyze what would be cleaned up
        const allOrders = await paymentService.getOrdersByStatus('pending');
        const teamClaimOrders = allOrders.filter(o => o.type === 'team_claim');
        
        // Group by user + team to find duplicates
        const orderGroups = {};
        teamClaimOrders.forEach(order => {
          const key = `${order.userId}_${order.teamId}`;
          if (!orderGroups[key]) orderGroups[key] = [];
          orderGroups[key].push(order);
        });
        
        const duplicateGroups = Object.entries(orderGroups).filter(([key, orders]) => orders.length > 1);
        const totalDuplicates = duplicateGroups.reduce((sum, [key, orders]) => sum + (orders.length - 1), 0);
        
        const embed = new EmbedBuilder()
          .setTitle('🔍 Cleanup Analysis (Dry Run)')
          .setColor(0xffaa00)
          .addFields(
            { name: '📊 Total Orders', value: `${teamClaimOrders.length}`, inline: true },
            { name: '📋 Duplicate Groups', value: `${duplicateGroups.length}`, inline: true },
            { name: '🗑️ Orders to Remove', value: `${totalDuplicates}`, inline: true }
          )
          .setTimestamp();
        
        if (duplicateGroups.length > 0) {
          const exampleText = duplicateGroups.slice(0, 5).map(([key, orders]) => {
            const [userId, teamId] = key.split('_');
            return `• <@${userId}> - ${teamId}: ${orders.length} orders`;
          }).join('\n');
          
          embed.addFields({
            name: '📋 Example Duplicates',
            value: exampleText + (duplicateGroups.length > 5 ? `\n... and ${duplicateGroups.length - 5} more` : ''),
            inline: false
          });
        }
        
        embed.addFields({
          name: '🛠️ Next Steps',
          value: 'Run `/admin cleanup-orders` without dry-run to perform cleanup',
          inline: false
        });
        
        await interaction.editReply({
          embeds: [embed],
          ephemeral: true
        });
        
      } else {
        // Actually perform the cleanup
        const result = await approvalService.cleanupDuplicateOrders();
        
        const embed = new EmbedBuilder()
          .setTitle(result.success ? '✅ Cleanup Complete' : '❌ Cleanup Failed')
          .setColor(result.success ? 0x00ff00 : 0xff0000)
          .setTimestamp();
        
        if (result.success) {
          embed.addFields(
            { name: '🗑️ Orders Cleaned', value: `${result.cleanedCount}`, inline: true },
            { name: '👑 Cleaned By', value: interaction.user.displayName || interaction.user.username, inline: true }
          );
        } else {
          embed.addFields({
            name: '❌ Error',
            value: result.error || 'Unknown error occurred',
            inline: false
          });
        }
        
        await interaction.editReply({
          embeds: [embed],
          ephemeral: true
        });
        
        console.log(`🧹 Commissioner ${interaction.user.id} ran order cleanup: ${result.cleanedCount || 0} orders cleaned`);
      }
      
    } catch (error) {
      console.error('Error during cleanup:', error);
      await interaction.editReply({
        content: '❌ Failed to perform cleanup. Please try again.',
        ephemeral: true
      });
    }
  },

  async handleForceClearBids(interaction) {
    const teamName = interaction.options.getString('team');
    const { loadData, saveData } = require('../services/storage');
    const { safeReply } = require('../utils/interaction');

    try {
      const bids = loadData('bids') || {};
      let clearedCount = 0;

      if (teamName) {
        // Clear specific team
        if (bids[teamName]) {
          delete bids[teamName];
          clearedCount = 1;
        }
      } else {
        // Clear all bids
        clearedCount = Object.keys(bids).length;
        Object.keys(bids).forEach(key => delete bids[key]);
      }

      saveData('bids', bids);

      const embed = new EmbedBuilder()
        .setTitle('🔨 Force Clear Bids')
        .setColor(0xff9900)
        .addFields(
          { name: '🗑️ Cleared', value: `${clearedCount} bid war(s)`, inline: true },
          { name: '🎯 Target', value: teamName || 'All teams', inline: true },
          { name: '👑 Admin', value: `<@${interaction.user.id}>`, inline: true }
        )
        .setTimestamp();

      await safeReply(interaction, { embeds: [embed], ephemeral: true });
      console.log(`🔨 Admin force cleared ${clearedCount} bid wars`);

    } catch (error) {
      console.error('Error force clearing bids:', error);
      await safeReply(interaction, {
        content: '❌ Failed to force clear bids',
        ephemeral: true
      });
    }
  },

  async handleForceClearClaims(interaction) {
    const targetUser = interaction.options.getUser('user');
    const { loadData, saveData } = require('../services/storage');
    const teamClaimManager = require('../services/team-claim-manager');

    try {
      const pendingClaims = loadData('pending-claims') || {};
      let clearedCount = 0;

      if (targetUser) {
        // Clear specific user's claims
        Object.keys(pendingClaims).forEach(key => {
          if (pendingClaims[key].userId === targetUser.id) {
            delete pendingClaims[key];
            clearedCount++;
          }
        });
      } else {
        // Clear all claims
        clearedCount = Object.keys(pendingClaims).length;
        Object.keys(pendingClaims).forEach(key => delete pendingClaims[key]);
      }

      saveData('pending-claims', pendingClaims);

      // CRITICAL: Update TeamClaimManager's in-memory cache to match storage
      teamClaimManager.pendingClaims = pendingClaims;

      // Also clear all timers to prevent phantom expiry events
      teamClaimManager.claimTimers.clear();

      const embed = new EmbedBuilder()
        .setTitle('🔨 Force Clear Claims')
        .setColor(0xff9900)
        .addFields(
          { name: '🗑️ Cleared', value: `${clearedCount} pending claim(s)`, inline: true },
          { name: '🎯 Target', value: targetUser ? `<@${targetUser.id}>` : 'All users', inline: true },
          { name: '👑 Admin', value: `<@${interaction.user.id}>`, inline: true }
        )
        .setTimestamp();

      await safeReply(interaction, { embeds: [embed], ephemeral: true });
      console.log(`🔨 Admin force cleared ${clearedCount} pending claims`);

      // Refresh team list after clearing claims
      const teamListService = require('../services/teamListService');
      teamListService.scheduleRefresh(interaction.guild).catch(error => {
        console.error('⚠️ Team list refresh failed after clearing claims:', error);
      });

    } catch (error) {
      console.error('Error force clearing claims:', error);
      await safeReply(interaction, {
        content: '❌ Failed to force clear claims',
        ephemeral: true
      });
    }
  },

  async handleSystemStatus(interaction) {
    const { loadData } = require('../services/storage');
    
    try {
      // Load all relevant data
      const bids = loadData('bids') || {};
      const pendingClaims = loadData('pending-claims') || {};
      const orders = loadData('orders') || [];
      const teams = loadData('teams') || {};
      const users = loadData('users') || {};
      
      // Count statuses
      const activeBids = Object.keys(bids);
      const activeClaims = Object.values(pendingClaims).filter(c => c.status === 'pending_payment');
      const pendingOrders = orders.filter(o => o.status === 'pending');
      
      const embed = new EmbedBuilder()
        .setTitle('🔍 System Status Report')
        .setColor(0x0099ff)
        .setTimestamp();
      
      // Active Bid Wars
      if (activeBids.length > 0) {
        const bidText = activeBids.map(team => {
          const bid = bids[team];
          return `• **${team}**: $${bid.currentBid} by <@${bid.currentBidder}>`;
        }).join('\n');
        embed.addFields({
          name: `🔥 Active Bid Wars (${activeBids.length})`,
          value: bidText.substring(0, 1024),
          inline: false
        });
      } else {
        embed.addFields({
          name: '🔥 Active Bid Wars',
          value: 'None',
          inline: false
        });
      }
      
      // Pending Claims
      if (activeClaims.length > 0) {
        const claimText = activeClaims.map(claim => {
          const hoursLeft = Math.ceil((claim.paymentDeadline - Date.now()) / (1000 * 60 * 60));
          return `• **${claim.teamName}**: <@${claim.userId}> (${hoursLeft}h left)`;
        }).join('\n');
        embed.addFields({
          name: `⏰ Pending Claims (${activeClaims.length})`,
          value: claimText.substring(0, 1024),
          inline: false
        });
      } else {
        embed.addFields({
          name: '⏰ Pending Claims',
          value: 'None',
          inline: false
        });
      }
      
      // Pending Orders
      if (pendingOrders.length > 0) {
        embed.addFields({
          name: `📦 Pending Orders`,
          value: `${pendingOrders.length} orders awaiting payment`,
          inline: true
        });
      }
      
      // System Stats
      embed.addFields(
        { name: '👥 Total Users', value: `${Object.keys(users).length}`, inline: true },
        { name: '🏈 Teams Owned', value: `${Object.keys(teams).length}`, inline: true }
      );
      
      // Quick Actions
      embed.addFields({
        name: '🛠️ Quick Actions',
        value: '`/admin force-clear-bids` - Clear bid wars\n`/admin force-clear-claims` - Clear pending claims\n`/admin cancel-claim` - Cancel specific claim',
        inline: false
      });
      
      await interaction.editReply({ embeds: [embed] });
      
    } catch (error) {
      console.error('Error getting system status:', error);
      await interaction.editReply({
        content: '❌ Failed to get system status',
        ephemeral: true
      });
    }
  },

  async handleResetTeamStatus(interaction) {
    const teamName = interaction.options.getString('team');
    const { loadData, saveData } = require('../services/storage');
    const teamService = require('../services/teams');
    
    try {
      // Clear from all systems
      let cleared = [];
      
      // 1. Clear from bids
      const bids = loadData('bids') || {};
      if (bids[teamName]) {
        delete bids[teamName];
        saveData('bids', bids);
        cleared.push('Active bid war');
      }
      
      // 2. Clear from pending claims
      const pendingClaims = loadData('pending-claims') || {};
      Object.keys(pendingClaims).forEach(key => {
        if (pendingClaims[key].teamName === teamName) {
          delete pendingClaims[key];
          cleared.push('Pending claim');
        }
      });
      saveData('pending-claims', pendingClaims);
      
      // 3. Clear from team ownership
      const teams = loadData('teams') || {};
      if (teams[teamName]) {
        delete teams[teamName];
        saveData('teams', teams);
        cleared.push('Team ownership');
      }
      
      // 4. Clear from orders
      const orders = loadData('orders') || [];
      const filteredOrders = orders.filter(o => o.teamId !== teamName && o.teamName !== teamName);
      if (filteredOrders.length < orders.length) {
        saveData('orders', filteredOrders);
        cleared.push(`${orders.length - filteredOrders.length} order(s)`);
      }
      
      const embed = new EmbedBuilder()
        .setTitle('✅ Team Status Reset')
        .setColor(0x00ff00)
        .addFields(
          { name: '🏈 Team', value: teamName, inline: true },
          { name: '🔄 Status', value: 'Available', inline: true },
          { name: '🗑️ Cleared', value: cleared.length > 0 ? cleared.join('\n') : 'Nothing to clear', inline: false },
          { name: '👑 Admin', value: `<@${interaction.user.id}>`, inline: true }
        )
        .setTimestamp();
      
      await interaction.editReply({ embeds: [embed] });
      
      // Refresh team list
      const teamListService = require('../services/teamListService');
      await teamListService.scheduleRefresh(interaction.guild);
      
      console.log(`🔄 Admin reset team status for ${teamName}`);
      
    } catch (error) {
      console.error('Error resetting team status:', error);
      await interaction.editReply({
        content: '❌ Failed to reset team status',
        ephemeral: true
      });
    }
  },

  async handleAssistClaim(interaction) {
    try {
      const targetUser = interaction.options.getUser('user');
      const teamName = interaction.options.getString('team');
      const reason = interaction.options.getString('reason') || 'Commissioner assistance';

      const { teamUtils } = require('../data/teams');
      const teamClaimManager = require('../services/team-claim-manager');
      const biddingService = require('../services/bidding');

      // Validate team name
      if (!teamUtils.isValidTeam(teamName)) {
        await interaction.editReply({
          content: `❌ Invalid team name: ${teamName}`,
          ephemeral: true
        });
        return;
      }

      const tier = teamUtils.getTeamTier(teamName);
      const price = teamUtils.getTeamPrice(teamName);
      const teamLogo = teamUtils.getTeamLogo(teamName);
      const teamColor = teamUtils.getTeamColor(teamName);

      // Check if user has an existing claim
      const existingClaim = await teamClaimManager.getUserActiveClaim(targetUser.id);
      if (existingClaim) {
        await interaction.editReply({
          content: `❌ <@${targetUser.id}> already has an active claim for **${existingClaim.teamName}**. Please cancel it first.`,
          ephemeral: true
        });
        return;
      }

      // Check team availability
      const teamService = require('../services/teams');
      const isAvailable = teamService.isTeamAvailable(teamName);
      const currentOwner = !isAvailable ? Object.values(teamService.getTeamOwnership()).find(t => t.ownerId && Object.keys(teamService.getTeamOwnership()).find(k => k === teamName)) : null;

      if (!isAvailable) {
        // Team is owned, start bid war
        // Determine channel based on tier
        const teamTier = teamService.getTeamTier(teamName);
        const teamTierInfo = teamService.getTierConfig(teamTier);
        const channelType = teamTierInfo && teamTierInfo.bidOnly ? 'TIER1_BIDDING' : 'BID_WARS';
        const result = await biddingService.startBidWar(teamName, targetUser.id, interaction.guild, channelType);
        if (result.success) {
          const embed = new EmbedBuilder()
            .setTitle('🔥 Assisted Bid War Started!')
            .setDescription(`**${teamName}** is already claimed, so a bid war has been started for <@${targetUser.id}>`)
            .addFields(
              { name: '🏈 Team', value: teamName, inline: true },
              { name: '🎯 For User', value: `<@${targetUser.id}>`, inline: true },
              { name: '📍 Bid Thread', value: `<#${result.threadId}>`, inline: true },
              { name: '👨‍💼 Commissioner', value: `<@${interaction.user.id}>`, inline: true },
              { name: '📝 Reason', value: reason, inline: false }
            )
            .setColor(0xFF4500)
            .setThumbnail(teamLogo)
            .setTimestamp();

          await interaction.editReply({ embeds: [embed] });

          // Trigger team list refresh after successful bid war start
          const teamListService = require('../services/teamListService');
          teamListService.scheduleRefresh(interaction.guild).catch(error => {
            console.error('⚠️ Team list refresh failed after assist bid war:', error);
          });

          // Notify the user via DM
          try {
            const userEmbed = new EmbedBuilder()
              .setTitle('🔥 Bid War Started For You!')
              .setDescription(`A commissioner has started a bid war for **${teamName}** on your behalf.`)
              .addFields(
                { name: '📍 Location', value: `<#${result.threadId}>`, inline: true },
                { name: '💰 Starting Bid', value: `$${price}`, inline: true },
                { name: '📝 Reason', value: reason, inline: false }
              )
              .setColor(teamColor)
              .setThumbnail(teamLogo);

            await targetUser.send({ embeds: [userEmbed] });
          } catch (dmError) {
            console.log(`⚠️ Could not DM user ${targetUser.tag} about assisted bid war`);
          }

        } else {
          await interaction.editReply({
            content: `❌ Failed to start bid war for ${teamName}: ${result.error}`,
            ephemeral: true
          });
        }
        return;
      }

      // Team is available, proceed with reservation (Tier 2-4) or bid war (Tier 1)
      const tierConfig = teamService.getTierConfig(tier);

      if (tierConfig.bidOnly) {
        // Tier 1 - start bid war in TIER1_BIDDING channel
        const result = await biddingService.startBidWar(teamName, targetUser.id, interaction.guild, 'TIER1_BIDDING');
        if (result.success) {
          const embed = new EmbedBuilder()
            .setTitle('👑 Assisted Tier 1 Bid Started!')
            .setDescription(`**${teamName}** bid war has been started for <@${targetUser.id}>`)
            .addFields(
              { name: '🏈 Team', value: teamName, inline: true },
              { name: '🎯 For User', value: `<@${targetUser.id}>`, inline: true },
              { name: '📍 Bid Thread', value: `<#${result.threadId}>`, inline: true },
              { name: '👨‍💼 Commissioner', value: `<@${interaction.user.id}>`, inline: true },
              { name: '📝 Reason', value: reason, inline: false }
            )
            .setColor(0xFF0000)
            .setThumbnail(teamLogo)
            .setTimestamp();

          await interaction.editReply({ embeds: [embed] });

          // Trigger team list refresh after successful Tier 1 assist claim
          const teamListService = require('../services/teamListService');
          teamListService.scheduleRefresh(interaction.guild).catch(error => {
            console.error('⚠️ Team list refresh failed after T1 assist claim:', error);
          });
        } else {
          await interaction.editReply({
            content: `❌ Failed to start Tier 1 bid for ${teamName}: ${result.error}`,
            ephemeral: true
          });
        }
      } else {
        // Tier 2-4 - start reservation
        const result = await teamClaimManager.startTeamReservation(targetUser.id, teamName, price, tier, interaction.guild);
        if (result.success) {
          const challengeExpires = Math.floor(result.challengeDeadline / 1000);
          const embed = new EmbedBuilder()
            .setTitle('🔒 Assisted Team Reservation!')
            .setDescription(`**${teamName}** has been reserved for <@${targetUser.id}>`)
            .addFields(
              { name: '🏈 Team', value: teamName, inline: true },
              { name: '💰 Price', value: `$${price}`, inline: true },
              { name: '⏰ Challenge Window', value: `<t:${challengeExpires}:R>`, inline: true },
              { name: '🎯 For User', value: `<@${targetUser.id}>`, inline: true },
              { name: '👨‍💼 Commissioner', value: `<@${interaction.user.id}>`, inline: true },
              { name: '📝 Reason', value: reason, inline: false }
            )
            .setColor(teamColor)
            .setThumbnail(teamLogo)
            .setTimestamp();

          await interaction.editReply({ embeds: [embed] });

          // Trigger team list refresh after successful assist claim reservation
          const teamListService = require('../services/teamListService');
          teamListService.scheduleRefresh(interaction.guild).catch(error => {
            console.error('⚠️ Team list refresh failed after assist claim:', error);
          });

          // Notify the user via DM
          try {
            const userEmbed = new EmbedBuilder()
              .setTitle('🔒 Team Reserved For You!')
              .setDescription(`A commissioner has reserved **${teamName}** for you.`)
              .addFields(
                { name: '💰 Price', value: `$${price}`, inline: true },
                { name: '⏰ Challenge Window', value: `<t:${challengeExpires}:R>`, inline: true },
                { name: '📋 What happens next?', value: `• **2 hours** for others to challenge\n• If unchallenged, you'll get payment instructions\n• If challenged, a bid war will start`, inline: false },
                { name: '📝 Reason', value: reason, inline: false }
              )
              .setColor(teamColor)
              .setThumbnail(teamLogo);

            await targetUser.send({ embeds: [userEmbed] });
          } catch (dmError) {
            console.log(`⚠️ Could not DM user ${targetUser.tag} about assisted reservation`);
          }

        } else {
          await interaction.editReply({
            content: `❌ Failed to reserve ${teamName}: ${result.error}`,
            ephemeral: true
          });
        }
      }

      console.log(`🤝 Commissioner ${interaction.user.tag} assisted ${targetUser.tag} with claiming ${teamName}`);

    } catch (error) {
      console.error('Error in assist claim:', error);
      await interaction.editReply({
        content: '❌ Failed to assist with team claim',
        ephemeral: true
      });
    }
  },

  /**
   * Handle assist-bid subcommand
   */
  async handleAssistBid(interaction) {
    try {
      const targetUser = interaction.options.getUser('user');
      const teamName = interaction.options.getString('team');
      const amount = interaction.options.getInteger('amount');
      const reason = interaction.options.getString('reason') || 'Commissioner assistance';

      // Check if there's an active bid war for this team
      const biddingService = require('../services/bidding');
      const enhancedBidding = require('../services/enhanced-bidding');
      const { teamUtils } = require('../data/teams');

      // Check both bidding systems for active auctions
      const activeBid = biddingService.activeBids[teamName];
      const enhancedBid = Object.values(enhancedBidding.bidWars || {}).find(bid =>
        bid.teamKey === teamName && (bid.status === 'ACTIVE' || bid.status === 'FINAL_ROUND')
      );

      if (!activeBid && !enhancedBid) {
        await interaction.editReply({
          content: `❌ No active bid war found for **${teamName}**. Start a bid war first using \`/team claim\` or \`/bid challenge\`.`,
          ephemeral: true
        });
        return;
      }

      // Get current bid details
      const currentBid = enhancedBid ? enhancedBid.currentBid : (activeBid ? activeBid.currentBid : 0);
      const minIncrement = enhancedBid ? enhancedBid.minIncrement : (activeBid ? activeBid.minIncrement : 5);
      const minBidAmount = currentBid + minIncrement;

      // Validate bid amount
      if (amount < minBidAmount) {
        await interaction.editReply({
          content: `❌ Bid amount must be at least **$${minBidAmount}** (current bid: $${currentBid} + min increment: $${minIncrement})`,
          ephemeral: true
        });
        return;
      }

      // Place the bid using the appropriate service
      let result;
      if (enhancedBid) {
        // Use enhanced bidding service
        result = await enhancedBidding.placeBid(teamName, targetUser.id, amount, interaction.guild);
      } else {
        // Use regular bidding service
        result = await biddingService.placeBid(teamName, targetUser.id, amount, interaction.guild);
      }

      if (result && result.success) {
        const teamLogo = teamUtils.getTeamLogo(teamName);
        const teamColor = teamUtils.getTeamColor(teamName);

        const embed = new EmbedBuilder()
          .setTitle('💰 Assisted Bid Placed!')
          .setDescription(`Successfully placed a bid for <@${targetUser.id}> on **${teamName}**`)
          .addFields(
            { name: '🏈 Team', value: teamName, inline: true },
            { name: '💵 Bid Amount', value: `$${amount}`, inline: true },
            { name: '👤 Bidder', value: `<@${targetUser.id}>`, inline: true },
            { name: '📍 Thread', value: enhancedBid ? `<#${enhancedBid.threadId}>` : `<#${activeBid.threadId}>`, inline: true },
            { name: '👨‍💼 Assisted By', value: `<@${interaction.user.id}>`, inline: true },
            { name: '📝 Reason', value: reason, inline: false }
          )
          .setColor(teamColor)
          .setThumbnail(teamLogo)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed] });

        // Notify the user via DM
        try {
          const userEmbed = new EmbedBuilder()
            .setTitle('💰 Bid Placed For You!')
            .setDescription(`A commissioner has placed a bid on **${teamName}** on your behalf.`)
            .addFields(
              { name: '💵 Your Bid', value: `$${amount}`, inline: true },
              { name: '📍 Location', value: enhancedBid ? `<#${enhancedBid.threadId}>` : `<#${activeBid.threadId}>`, inline: true },
              { name: '📝 Reason', value: reason, inline: false }
            )
            .setColor(teamColor)
            .setThumbnail(teamLogo);

          await targetUser.send({ embeds: [userEmbed] });
        } catch (dmError) {
          console.log(`⚠️ Could not DM user ${targetUser.tag} about assisted bid`);
        }

        console.log(`🤝 Commissioner ${interaction.user.tag} assisted ${targetUser.tag} with bidding $${amount} on ${teamName}`);

      } else {
        const errorMessage = result ? result.error : 'Unknown error occurred';
        await interaction.editReply({
          content: `❌ Failed to place bid: ${errorMessage}`,
          ephemeral: true
        });
      }

    } catch (error) {
      console.error('Error in assist bid:', error);
      await interaction.editReply({
        content: '❌ Failed to assist with bid placement',
        ephemeral: true
      });
    }
  },

  /**
   * Handle assist-challenge subcommand
   */
  async handleAssistChallenge(interaction) {
    try {
      const targetUser = interaction.options.getUser('user');
      const teamName = interaction.options.getString('team');
      const reason = interaction.options.getString('reason') || 'Commissioner assistance';

      const teamService = require('../services/teams');
      const biddingService = require('../services/bidding');
      const teamClaimManager = require('../services/team-claim-manager');
      const { teamUtils } = require('../data/teams');

      // Check if team exists
      if (!teamUtils.isValidTeam(teamName)) {
        await interaction.editReply({
          content: `❌ Invalid team name: **${teamName}**`,
          ephemeral: true
        });
        return;
      }

      // Get team tier and info
      const tier = teamService.getTeamTier(teamName);
      const tierInfo = teamService.getTierConfig(tier);
      const isAvailable = teamService.isTeamAvailable(teamName);
      const teamBeingClaimed = teamClaimManager.isTeamBeingClaimed(teamName);

      // Check if team is available for claim/challenge
      if (isAvailable && !teamBeingClaimed) {
        await interaction.editReply({
          content: `❌ **${teamName}** is available for direct claim. Use \`/admin assist-claim\` instead to help them claim it directly.`,
          ephemeral: true
        });
        return;
      }

      // Determine the correct channel based on tier
      const channelType = tierInfo && tierInfo.bidOnly ? 'TIER1_BIDDING' : 'BID_WARS';

      // Start bid war on behalf of the user
      const result = await biddingService.startBidWar(teamName, targetUser.id, interaction.guild, channelType);

      if (result && result.success) {
        const teamLogo = teamUtils.getTeamLogo(teamName);
        const teamColor = teamUtils.getTeamColor(teamName);
        const startPrice = tierInfo ? tierInfo.startPrice : 15;

        // If there was a pending claim, clean it up
        if (teamBeingClaimed) {
          const pendingClaim = Object.values(teamClaimManager.pendingClaims).find(claim =>
            claim.teamName === teamName && (claim.status === 'reserved' || claim.status === 'pending_payment')
          );

          if (pendingClaim) {
            await teamClaimManager.cancelClaim(pendingClaim.id);
            console.log(`🔄 Cancelled pending claim ${pendingClaim.id} due to assisted bid war`);
          }
        }

        const embed = new EmbedBuilder()
          .setTitle('⚔️ Assisted Challenge Started!')
          .setDescription(`Successfully started a bid war for <@${targetUser.id}> on **${teamName}**`)
          .addFields(
            { name: '🏈 Team', value: teamName, inline: true },
            { name: '💰 Starting Bid', value: `$${startPrice}`, inline: true },
            { name: '👤 Challenger', value: `<@${targetUser.id}>`, inline: true },
            { name: '📍 Thread', value: `<#${result.threadId}>`, inline: true },
            { name: '👨‍💼 Assisted By', value: `<@${interaction.user.id}>`, inline: true },
            { name: '📝 Reason', value: reason, inline: false }
          )
          .setColor(teamColor)
          .setThumbnail(teamLogo)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed] });

        // Notify the user via DM
        try {
          const userEmbed = new EmbedBuilder()
            .setTitle('⚔️ Bid War Started For You!')
            .setDescription(`A commissioner has started a bid war for **${teamName}** on your behalf.`)
            .addFields(
              { name: '📍 Location', value: `<#${result.threadId}>`, inline: true },
              { name: '💰 Starting Bid', value: `$${startPrice}`, inline: true },
              { name: '📝 Reason', value: reason, inline: false }
            )
            .setColor(teamColor)
            .setThumbnail(teamLogo);

          await targetUser.send({ embeds: [userEmbed] });
        } catch (dmError) {
          console.log(`⚠️ Could not DM user ${targetUser.tag} about assisted challenge`);
        }

        // Trigger team list refresh
        const teamListService = require('../services/teamListService');
        teamListService.scheduleRefresh(interaction.guild).catch(error => {
          console.error('⚠️ Team list refresh failed after assisted challenge:', error);
        });

        console.log(`🤝 Commissioner ${interaction.user.tag} assisted ${targetUser.tag} with challenging ${teamName}`);

      } else {
        const errorMessage = result ? result.error : 'Unknown error occurred';
        await interaction.editReply({
          content: `❌ Failed to start bid war: ${errorMessage}`,
          ephemeral: true
        });
      }

    } catch (error) {
      console.error('Error in assist challenge:', error);
      await interaction.editReply({
        content: '❌ Failed to assist with challenge',
        ephemeral: true
      });
    }
  },

  /**
   * Handle reversing a dev shop purchase
   */
  async handleReverseDevShop(interaction) {
    const orderId = interaction.options.getString('order-id');
    const { loadData, saveData } = require('../services/storage');

    try {
      // Load orders
      const orders = loadData('orders') || [];
      const orderIndex = orders.findIndex(o => o.id === orderId);

      if (orderIndex === -1) {
        await safeReply(interaction, {
          content: `❌ Order **${orderId}** not found.`,
          ephemeral: true
        });
        return;
      }

      const order = orders[orderIndex];

      // Check if it's a dev shop order
      if (order.type !== 'dev_shop_purchase') {
        await safeReply(interaction, {
          content: `⚠️ Order **${orderId}** is not a dev shop order (type: ${order.type}).\nAre you sure you want to reverse it?`,
          ephemeral: true
        });
        return;
      }

      // Update order status
      const originalStatus = order.status;
      order.status = 'reversed';
      order.reversedAt = new Date().toISOString();
      order.reversedBy = interaction.user.id;
      order.reversalReason = `Admin reversal by ${interaction.user.tag}`;

      // Save updated orders
      orders[orderIndex] = order;
      saveData('orders', orders);

      // Remove from prize pool if it was fulfilled
      let prizePoolAdjusted = false;
      if (originalStatus === 'fulfilled') {
        const prizePool = loadData('prizepool') || { total: 0, contributions: [] };
        const contributionIndex = prizePool.contributions.findIndex(c =>
          c.userId === order.userId &&
          c.teamKey === order.teamName &&
          c.reason?.includes('Dev Shop')
        );

        if (contributionIndex !== -1) {
          const removed = prizePool.contributions.splice(contributionIndex, 1)[0];
          prizePool.total -= removed.amount;
          prizePool.lastUpdated = Date.now();
          saveData('prizepool', prizePool);
          prizePoolAdjusted = true;
        }
      }

      // Create response embed
      const embed = new EmbedBuilder()
        .setTitle('🔄 Dev Shop Purchase Reversed')
        .setDescription('Successfully reversed the dev shop purchase.')
        .setColor(0xff9900)
        .addFields([
          { name: 'Order ID', value: order.id, inline: true },
          { name: 'User', value: `<@${order.userId}>`, inline: true },
          { name: 'Team', value: order.teamName || 'N/A', inline: true },
          { name: 'Item', value: order.itemLabel || 'Unknown', inline: true },
          { name: 'Amount', value: `$${order.amount}`, inline: true },
          { name: 'Original Status', value: originalStatus, inline: true }
        ]);

      if (order.playerName) {
        embed.addFields({ name: 'Player', value: order.playerName, inline: true });
      }

      if (prizePoolAdjusted) {
        embed.addFields({ name: '💰 Prize Pool', value: 'Amount removed from prize pool', inline: false });
      }

      embed.setFooter({
        text: `Reversed by ${interaction.user.tag}`,
        iconURL: interaction.user.displayAvatarURL()
      })
      .setTimestamp();

      await safeReply(interaction, { embeds: [embed] });

      // Try to notify the user
      try {
        const user = await interaction.client.users.fetch(order.userId);
        const userEmbed = new EmbedBuilder()
          .setTitle('⚠️ Dev Shop Purchase Reversed')
          .setDescription('Your dev shop purchase has been reversed by an administrator.')
          .setColor(0xff0000)
          .addFields([
            { name: 'Order ID', value: order.id, inline: true },
            { name: 'Item', value: order.itemLabel || 'Unknown', inline: true },
            { name: 'Amount', value: `$${order.amount}`, inline: true },
            { name: 'Reason', value: 'Admin reversal - Please contact a commissioner for details', inline: false }
          ])
          .setTimestamp();

        await user.send({ embeds: [userEmbed] });
        console.log(`✅ User ${user.tag} notified about dev shop reversal`);
      } catch (error) {
        console.log('⚠️ Could not notify user about reversal:', error.message);
      }

      console.log(`💼 [ADMIN] ${interaction.user.tag} reversed dev shop order ${orderId}`);

    } catch (error) {
      console.error('Error reversing dev shop order:', error);
      await safeReply(interaction, {
        content: '❌ Failed to reverse dev shop order. Check console for details.',
        ephemeral: true
      });
    }
  }

  /**
   * Handle staff/commissioner button interactions
   */
  async handleStaffButton(interaction) {
    const customId = interaction.customId;

    try {
      // Dev shop upgrade workflow buttons
      if (customId.startsWith('start_upgrade_')) {
        await this.handleStartUpgrade(interaction);
      } else if (customId.startsWith('add_notes_')) {
        await this.handleAddNotes(interaction);
      } else if (customId.startsWith('mark_complete_')) {
        await this.handleMarkComplete(interaction);
      } else {
        // Fall back to existing staff button handlers if they exist
        console.log(`⚠️ Unknown staff button: ${customId}`);
        await interaction.reply({
          content: '❓ Unknown button action. Please contact support.',
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('Error handling staff button:', error);
      await interaction.reply({
        content: '❌ An error occurred processing this button.',
        ephemeral: true
      });
    }
  }

  /**
   * Handle start upgrade button
   */
  async handleStartUpgrade(interaction) {
    const orderId = interaction.customId.replace('start_upgrade_', '');

    console.log(`🎮 [DEV SHOP] Start upgrade button clicked for order: ${orderId}`);

    try {
      const { loadData, saveData } = require('../services/storage');
      const orders = loadData('orders') || [];
      const orderIndex = orders.findIndex(o => o.id === orderId);

      if (orderIndex === -1) {
        // FIX: Use editReply since interaction should be deferred by router
        await interaction.editReply({
          content: '❌ Order not found.',
        });
        return;
      }

      const order = orders[orderIndex];

      // Update order status
      order.status = 'in_progress';
      order.startedBy = interaction.user.id;
      order.startedAt = new Date().toISOString();

      orders[orderIndex] = order;
      saveData('orders', orders);

      // Update the embed to show in progress - FIX: Replace \\n with actual line breaks
      const originalEmbed = interaction.message.embeds[0];
      const embed = new EmbedBuilder()
        .setTitle(originalEmbed.title)
        .setDescription(`**${order.teamName}** upgrade: **${order.itemLabel}**${order.playerName ? ` for **${order.playerName}**` : ''}\n\n**Status: 🔄 In Progress**`)
        .setColor(0xFFA500) // Orange for in progress
        .setTimestamp()
        .setFooter({ text: 'Commissioner Workspace • Upgrade in progress' });

      // Copy original fields and add new ones
      originalEmbed.fields.forEach(field => {
        if (field.name !== '⏰ Approved') { // Don't duplicate the timestamp field
          embed.addFields(field);
        }
      });

      // Add progress fields
      embed.addFields(
        { name: '👨‍💼 Started By', value: interaction.user.displayName, inline: true },
        { name: '🕐 Started', value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true }
      );

      // FIX: Use editReply instead of update since interaction is deferred
      await interaction.editReply({
        embeds: [embed],
        components: interaction.message.components
      });

      console.log(`🎮 [DEV SHOP] ${interaction.user.tag} started upgrade for order ${orderId}`);
    } catch (error) {
      console.error('Error starting upgrade:', error);
      // FIX: Use editReply for deferred interactions
      await interaction.editReply({
        content: '❌ Failed to start upgrade.',
      });
    }
  }

  /**
   * Handle add notes button
   */
  async handleAddNotes(interaction) {
    const orderId = interaction.customId.replace('add_notes_', '');

    const modal = new ModalBuilder()
      .setCustomId(`notes_modal_${orderId}`)
      .setTitle('Add Notes to Upgrade');

    const notesInput = new TextInputBuilder()
      .setCustomId('upgrade_notes')
      .setLabel('Upgrade Notes')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Add notes about this upgrade (e.g., special requirements, issues, etc.)')
      .setRequired(false)
      .setMaxLength(1000);

    const firstActionRow = new ActionRowBuilder().addComponents(notesInput);
    modal.addComponents(firstActionRow);

    await interaction.showModal(modal);
  }

  /**
   * Handle mark complete button
   */
  async handleMarkComplete(interaction) {
    const orderId = interaction.customId.replace('mark_complete_', '');

    try {
      const { loadData, saveData } = require('../services/storage');
      const orders = loadData('orders') || [];
      const orderIndex = orders.findIndex(o => o.id === orderId);

      if (orderIndex === -1) {
        // FIX: Use editReply since interaction should be deferred by router
        await interaction.editReply({
          content: '❌ Order not found.',
        });
        return;
      }

      const order = orders[orderIndex];

      // Update order status
      order.status = 'completed';
      order.completedBy = interaction.user.id;
      order.completedAt = new Date().toISOString();

      orders[orderIndex] = order;
      saveData('orders', orders);

      // Update the embed to show completed
      const originalEmbed = interaction.message.embeds[0];
      const embed = new EmbedBuilder()
        .setTitle(originalEmbed.title)
        .setDescription(`**${order.teamName}** upgrade completed: **${order.itemLabel}**${order.playerName ? ` for **${order.playerName}**` : ''}\n\n**Status: ✅ Complete**`)
        .setColor(0x00FF00) // Green for completed
        .setTimestamp()
        .setFooter({ text: 'Upgrade Complete • User has been notified' });

      // Copy original fields and add completion fields
      originalEmbed.fields.forEach(field => {
        if (!field.name.includes('Started') && field.name !== '⏰ Approved') {
          embed.addFields(field);
        }
      });

      // Add completion fields
      embed.addFields(
        { name: '✅ Completed By', value: interaction.user.displayName, inline: true },
        { name: '🕐 Completed', value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true }
      );

      // Remove buttons since order is complete
      await interaction.update({
        embeds: [embed],
        components: []
      });

      // Notify user via DM
      try {
        const user = await interaction.client.users.fetch(order.userId);
        const userEmbed = new EmbedBuilder()
          .setTitle('✅ Dev Shop Upgrade Complete!')
          .setDescription(`Your upgrade is now complete and ready to use in-game.`)
          .setColor(0x00FF00)
          .addFields([
            { name: '📦 Upgrade', value: order.itemLabel, inline: true },
            { name: '🏈 Team', value: order.teamName, inline: true },
            { name: '👤 Player', value: order.playerName || 'N/A', inline: true },
            { name: '✅ Completed By', value: interaction.user.displayName, inline: true }
          ])
          .setTimestamp();

        await user.send({ embeds: [userEmbed] });
        console.log(`✅ User ${user.tag} notified about completed upgrade`);
      } catch (error) {
        console.log('⚠️ Could not notify user about completion:', error.message);
      }

      // Update dev shop balance/availability
      await this.updateDevShopAfterCompletion(order);

      console.log(`✅ [DEV SHOP] ${interaction.user.tag} completed upgrade for order ${orderId}`);
    } catch (error) {
      console.error('Error marking upgrade complete:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: '❌ Failed to mark upgrade as complete.',
          ephemeral: true
        });
      } else {
        await interaction.followUp({
          content: '❌ Failed to mark upgrade as complete.',
          ephemeral: true
        });
      }
    }
  }

  /**
   * Update dev shop availability after completion
   */
  async updateDevShopAfterCompletion(order) {
    try {
      // This would integrate with the dev shop balance tracking
      // For now, just log the completion
      console.log(`🔄 [DEV SHOP] Order ${order.id} completed - dev shop balances should be updated`);

      // TODO: Integrate with dev shop portal to update team allowances
      // TODO: Update any persistent dev shop displays
    } catch (error) {
      console.error('Error updating dev shop after completion:', error);
    }
  }
};