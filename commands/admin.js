const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');
const { DevShopService, DEVSHOP_CATALOG } = require('../data/devshop');
const teamListService = require('../services/teamListService');
const teamService = require('../services/teams');
const { executeWithSafety, safeDeferReply, validateContext } = require('../utils/interaction');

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
        case 'system-status':
          await this.handleSystemStatus(interaction);
          break;
        case 'reset-team-status':
          await this.handleResetTeamStatus(interaction);
          break;
        case 'assist-claim':
          await this.handleAssistClaim(interaction);
          break;
        case 'refresh-teams':
          await this.handleRefreshTeams(interaction);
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

    if (subcommand === 'assist-claim') {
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

    // Create comprehensive dev shop overview
    const embed = new EmbedBuilder()
      .setTitle('🏪 Dev Shop - Madden Franchise Upgrades')
      .setDescription('Welcome to the Dev Shop! Purchase upgrades for your team based on your tier.')
      .setColor(0x00ff00);

    // Add tier information
    embed.addFields(
      {
        name: '📊 Tier System',
        value: '• **T1**: Premium teams (limited items)\n• **T2**: Competitive teams\n• **T3**: Solid teams\n• **T4**: Development teams (most items)',
        inline: false
      },
      {
        name: '💡 How to Use',
        value: '• Use `/shop view` to see your catalog\n• Use `/shop buy` to purchase items\n• Use `/shop buy-all` for 25% discount\n• Use `/shop limits` to check allowances',
        inline: false
      },
      {
        name: '🎁 Special Offers',
        value: '• **Buy All Package**: 25% off all tier items\n• **QB 90 XF Package**: Once per team per season\n• **Speed Boost**: Max 2 players per team',
        inline: false
      }
    );

    // Add item categories
    const categories = {
      'Elite Upgrades': ['QB_90_XF', 'XF_95', 'X_FACTOR'],
      'Player Abilities': ['SS_85', 'ROUTE_TECH_OR_ONE_STEP', 'SS_ABILITIES', 'ROOKIE_SS', 'KICKER_SS_85'],
      'Development': ['SPEED_PLUS3', 'NP', 'AGE_MINUS_1']
    };

    Object.entries(categories).forEach(([categoryName, itemKeys]) => {
      const items = itemKeys.map(key => {
        const item = DEVSHOP_CATALOG.items.find(i => i.key === key);
        return item ? `• ${item.label} - $${item.price}` : '';
      }).filter(Boolean);

      if (items.length > 0) {
        embed.addFields({
          name: categoryName,
          value: items.join('\n'),
          inline: true
        });
      }
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    // Add buttons for quick access
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('devshop_view_catalog')
          .setLabel('View Catalog')
          .setStyle(ButtonStyle.Primary)
          .setEmoji('👀'),
        new ButtonBuilder()
          .setCustomId('devshop_check_limits')
          .setLabel('Check Limits')
          .setStyle(ButtonStyle.Secondary)
          .setEmoji('📊'),
        new ButtonBuilder()
          .setCustomId('devshop_buy_all')
          .setLabel('Buy All (25% off)')
          .setStyle(ButtonStyle.Success)
          .setEmoji('🎁')
      );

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
          components: [row]
        });
        await interaction.editReply({
          content: `✅ Dev Shop overview updated in <#${channelId}>`,
          ephemeral: true
        });
      } else {
        await channel.send({
          embeds: [embed],
          components: [row]
        });
        await interaction.editReply({
          content: `✅ Dev Shop overview posted in <#${channelId}>`,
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
      const success = await teamListService.postTeamList(interaction.guild);
      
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
        await teamListService.postTeamList(interaction.guild);
        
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
    const { safeReply } = require('../utils/interaction');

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
        const success = TeamClaimManager.cancelClaim(claim.id);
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
    const { safeReply } = require('../utils/interaction');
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
      teamListService.postTeamList(interaction.guild).catch(error => {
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
      await teamListService.postTeamList(interaction.guild);
      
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
        const result = await biddingService.startBidWar(teamName, targetUser.id, interaction.guild, 'ADMIN_ASSISTED_CLAIM');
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
        // Tier 1 - start bid war
        const result = await biddingService.startBidWar(teamName, targetUser.id, interaction.guild, 'ADMIN_ASSISTED_T1_CLAIM');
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
  }
};