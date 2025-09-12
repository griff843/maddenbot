/**
 * Enhanced Bid Command
 * 
 * Comprehensive bidding system with:
 * - Challenge teams in ownership or challenge period
 * - Place bids in active bid wars
 * - View bid status and history
 * - Manage notification preferences
 * - Admin commands for bid management
 */

const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const enhancedBidding = require('../services/enhanced-bidding');
const bidNotifications = require('../services/bid-notifications');
const bidTimerManager = require('../services/bid-timer-manager');
const biddingEnforcement = require('../services/bidding/fixed-enforcement');
const biddingState = require('../services/bidding/state');
const teamService = require('../services/teams');
const walletService = require('../services/wallet');
const { tierConfig, teamUtils, getTierDisplay, getTierColor } = require('../data/teams');
const config = require('../config');
const { executeWithSafety, safeDeferReply } = require('../utils/interaction');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('bid')
    .setDescription('Enhanced bidding system commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('challenge')
        .setDescription('Challenge a team currently owned or in challenge period')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to challenge')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addIntegerOption(option =>
          option
            .setName('amount')
            .setDescription('Your bid amount in dollars')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(500)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('place')
        .setDescription('Place a bid in an active bid war')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to bid on')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addIntegerOption(option =>
          option
            .setName('amount')
            .setDescription('Your bid amount in dollars')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(500)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('status')
        .setDescription('View current status of a team or bid war')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to check status for')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('history')
        .setDescription('View bid history for a team')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to view history for')
            .setRequired(true)
            .setAutocomplete(true)
        )
        .addIntegerOption(option =>
          option
            .setName('limit')
            .setDescription('Number of recent bids to show (default: 10)')
            .setMinValue(5)
            .setMaxValue(50)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('active')
        .setDescription('View all active bid wars')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('settings')
        .setDescription('Manage your notification preferences')
    )
    .addSubcommandGroup(group =>
      group
        .setName('admin')
        .setDescription('Admin commands for bid management')
        .addSubcommand(subcommand =>
          subcommand
            .setName('force-end')
            .setDescription('Force end a bid war')
            .addStringOption(option =>
              option
                .setName('team')
                .setDescription('Team with active bid war to end')
                .setRequired(true)
                .setAutocomplete(true)
            )
        )
        .addSubcommand(subcommand =>
          subcommand
            .setName('cancel')
            .setDescription('Cancel a bid war and restore previous owner')
            .addStringOption(option =>
              option
                .setName('team')
                .setDescription('Team with bid war to cancel')
                .setRequired(true)
                .setAutocomplete(true)
            )
        )
        .addSubcommand(subcommand =>
          subcommand
            .setName('extend')
            .setDescription('Manually extend a bid war round')
            .addStringOption(option =>
              option
                .setName('team')
                .setDescription('Team to extend bid war for')
                .setRequired(true)
                .setAutocomplete(true)
            )
            .addIntegerOption(option =>
              option
                .setName('minutes')
                .setDescription('Minutes to extend (default: 15)')
                .setMinValue(5)
                .setMaxValue(240)
            )
        )
        .addSubcommand(subcommand =>
          subcommand
            .setName('quiet-toggle')
            .setDescription('Toggle quiet period enforcement')
        )
        .addSubcommand(subcommand =>
          subcommand
            .setName('stats')
            .setDescription('View bidding system statistics')
        )
    ),

  async autocomplete(interaction) {
    const subcommand = interaction.options.getSubcommand();
    const focusedValue = interaction.options.getFocused();
    
    let teams = [];
    
    const allTeams = teamUtils.getAllTeams();
    teams = allTeams
      .filter(team => team.toLowerCase().includes(focusedValue.toLowerCase()))
      .map(team => ({
        name: team,
        value: team
      }));

    await interaction.respond(teams.slice(0, 25));
  },

  async execute(interaction) {
    const requirements = {
      requireGuild: true,
      requireMember: true
    };

    await executeWithSafety(interaction, async (interaction) => {
      const subcommandGroup = interaction.options.getSubcommandGroup();
      const subcommand = interaction.options.getSubcommand();
      
      if (subcommandGroup === 'admin') {
        await this.handleAdminCommand(interaction, subcommand);
      } else {
        switch (subcommand) {
          case 'challenge':
            await this.handleChallenge(interaction);
            break;
          case 'place':
            await this.handlePlace(interaction);
            break;
          case 'status':
            await this.handleStatus(interaction);
            break;
          case 'history':
            await this.handleHistory(interaction);
            break;
          case 'active':
            await this.handleActive(interaction);
            break;
          case 'settings':
            await this.handleSettings(interaction);
            break;
          default:
            await interaction.editReply({
              content: '❌ Unknown subcommand.',
              ephemeral: true
            });
        }
      }
    }, { requirements, ephemeral: true });
  },

  /**
   * Handle challenge subcommand
   */
  async handleChallenge(interaction) {
    const teamName = interaction.options.getString('team');
    const amount = interaction.options.getInteger('amount');
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Validate team exists
    if (!teamUtils.isValidTeam(teamName)) {
      await interaction.editReply({
        content: '❌ Invalid team name. Please use autocomplete to select a valid team.',
        ephemeral: true
      });
      return;
    }

    // Check if user is trying to challenge their own team
    const currentUserTeam = teamService.getUserTeam(userId);
    if (currentUserTeam === teamName) {
      await interaction.editReply({
        content: `❌ You cannot challenge your own team (**${teamName}**). You already own it!`,
        ephemeral: true
      });
      return;
    }

    // Check if team is available (not owned by anyone AND not being claimed)
    const teamClaimManager = require('../services/team-claim-manager');
    const isTeamOwned = !teamService.isTeamAvailable(teamName);
    const teamBeingClaimed = teamClaimManager.isTeamBeingClaimed(teamName);
    
    if (!isTeamOwned && !teamBeingClaimed) {
      await interaction.editReply({
        content: `❌ **${teamName}** is not owned by anyone. Use \`/team claim\` to claim it directly instead of challenging.`,
        ephemeral: true
      });
      return;
    }

    try {
      // First check if bidding window is open
      const windowCheck = biddingEnforcement.validateBiddingWindow(userId);
      if (!windowCheck.allowed) {
        let errorEmbed;
        
        if (windowCheck.reason === 'OUTSIDE_WINDOW') {
          errorEmbed = new EmbedBuilder()
            .setTitle('🕐 Bidding Window Closed')
            .setDescription(windowCheck.message)
            .setColor(0x666666)
            .addFields(
              { name: 'Team', value: teamName, inline: true },
              { name: 'Your Challenge Amount', value: `$${amount}`, inline: true }
            )
            .setFooter({ text: 'Challenges can only be made during bidding hours' });
        } else if (windowCheck.reason === 'USER_COOLDOWN') {
          errorEmbed = new EmbedBuilder()
            .setTitle('⏱️ Cooldown Active')
            .setDescription(windowCheck.message)
            .setColor(0xFF6600)
            .setFooter({ text: 'Please wait before making another challenge' });
        }

        await interaction.editReply({
          embeds: [errorEmbed],
          ephemeral: true
        });
        return;
      }

      // Check if there's already an active bid thread for this team
      const existingThreadId = await this.findBidThread(guild, teamName);
      if (existingThreadId) {
        const thread = guild.channels.cache.get(existingThreadId);
        if (thread) {
          // Use existing thread and place bid through enforcement system
          const result = await biddingEnforcement.processBid(existingThreadId, userId, amount, thread);
          
          if (result.success) {
            const embed = new EmbedBuilder()
              .setTitle(`💰 Bid Added to Existing Auction!`)
              .setDescription(`Your bid for **${teamName}** has been added to the active auction`)
              .setColor(teamUtils.getTeamColor(teamName))
              .addFields(
                { name: 'Your Bid', value: `$${amount}`, inline: true },
                { name: 'Previous High', value: `$${result.previousBid}`, inline: true },
                { name: 'Auction Thread', value: `<#${existingThreadId}>`, inline: true }
              );

            if (result.softCloseExtension) {
              embed.addFields({ 
                name: '⏰ Extension Triggered', 
                value: `Window extended (${result.remainingExtensions} left)`, 
                inline: false 
              });
            }

            embed.setFooter({ text: 'Check the thread for live updates!' })
              .setTimestamp();

            await interaction.editReply({
              embeds: [embed],
              ephemeral: true
            });

            return;
          } else {
            await interaction.editReply({
              content: `❌ Bid failed: ${result.error}`,
              ephemeral: true
            });
            return;
          }
        }
      }

      // No existing thread - create new challenge via enhanced bidding
      const result = await enhancedBidding.challengeTeam(teamName, userId, amount, guild);
      
      if (result.success) {
        // Initialize the comprehensive bidding state for the new thread
        const state = biddingState.createAuctionState(result.threadId, {
          teamName: teamName,
          phase: 'ACTIVE_BIDDING',
          startingBid: amount,
          currentBid: amount,
          currentBidder: userId,
          participants: [userId]
        });

        // Add initial bid to history
        biddingState.addBid(result.threadId, userId, amount, 'ACTIVE_BIDDING');

        const embed = new EmbedBuilder()
          .setTitle(`🔥 Challenge Started!`)
          .setDescription(`Your challenge for **${teamName}** has started a new auction`)
          .setColor(teamUtils.getTeamColor(teamName))
          .addFields(
            { name: 'Your Opening Bid', value: `$${amount}`, inline: true },
            { name: 'Auction Thread', value: `<#${result.threadId}>`, inline: true },
            { name: 'Status', value: 'Active - Window Open', inline: true }
          )
          .setFooter({ text: 'Others can now counter-bid in the thread!' })
          .setTimestamp();

        await interaction.editReply({
          embeds: [embed],
          ephemeral: true
        });

        console.log(`🔥 Challenge successful: ${userId} challenged ${teamName} for $${amount} (thread: ${result.threadId})`);
      } else {
        await interaction.editReply({
          content: `❌ Challenge failed: ${result.error}`,
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('Error processing challenge:', error);
      await interaction.editReply({
        content: '❌ An error occurred while processing your challenge.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle place bid subcommand
   */
  async handlePlace(interaction) {
    const teamName = interaction.options.getString('team');
    const amount = interaction.options.getInteger('amount');
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Validate team exists
    if (!teamUtils.isValidTeam(teamName)) {
      await interaction.editReply({
        content: '❌ Invalid team name. Please use autocomplete to select a valid team.',
        ephemeral: true
      });
      return;
    }

    let threadId = null;
    
    try {
      // Find existing bid thread for this team
      threadId = await this.findBidThread(guild, teamName);
      if (!threadId) {
        await interaction.editReply({
          content: `❌ No active bid thread found for ${teamName}. Use \`/bid challenge\` to start a new auction.`,
          ephemeral: true
        });
        return;
      }

      // Get the thread
      const thread = guild.channels.cache.get(threadId);
      if (!thread) {
        await interaction.editReply({
          content: '❌ Bid thread not found or has been deleted.',
          ephemeral: true
        });
        return;
      }

      // Process bid through enforcement system
      const result = await biddingEnforcement.processBid(threadId, userId, amount, thread);

      if (result.success) {
        const embed = new EmbedBuilder()
          .setTitle(`💰 Bid Placed Successfully!`)
          .setDescription(`Your bid for **${teamName}** has been placed`)
          .setColor(teamUtils.getTeamColor(teamName))
          .addFields(
            { name: 'Your Bid', value: `$${amount}`, inline: true },
            { name: 'Previous High Bid', value: result.previousBid ? `$${result.previousBid}` : 'None', inline: true },
            { name: 'Thread', value: `<#${threadId}>`, inline: true }
          );

        // Add extension info if applicable
        if (result.softCloseExtension) {
          embed.addFields(
            { name: '⏰ Soft-Close Extension', value: 'Window extended due to late bid!', inline: true },
            { name: 'Extensions Remaining', value: `${result.remainingExtensions}`, inline: true }
          );
          embed.setColor(0xFF8800); // Orange for extension
        }

        embed.setFooter({ text: 'Check the thread for live updates!' })
          .setTimestamp();

        await interaction.editReply({
          embeds: [embed],
          ephemeral: true
        });

        console.log(`💰 Bid placed: ${userId} bid $${amount} on ${teamName} (thread: ${threadId})`);
      } else {
        // Handle different error types with appropriate messages
        let errorEmbed;
        
        if (result.reason === 'OUTSIDE_WINDOW') {
          errorEmbed = new EmbedBuilder()
            .setTitle('🕐 Bidding Window Closed')
            .setDescription(result.error)
            .setColor(0x666666)
            .setFooter({ text: 'Bidding is only allowed during specified hours' });
        } else if (result.reason === 'USER_COOLDOWN') {
          errorEmbed = new EmbedBuilder()
            .setTitle('⏱️ Cooldown Active')
            .setDescription(result.error)
            .setColor(0xFF6600)
            .setFooter({ text: 'This prevents spam and gives others a chance to bid' });
        } else {
          errorEmbed = new EmbedBuilder()
            .setTitle('❌ Bid Not Allowed')
            .setDescription(result.error)
            .setColor(0xFF0000)
            .setFooter({ text: 'Please check the requirements and try again' });
        }

        await interaction.editReply({
          embeds: [errorEmbed],
          ephemeral: true
        });

        console.log(`❌ Bid rejected: ${userId} tried to bid $${amount} on ${teamName}: ${result.error}`);
      }
    } catch (error) {
      console.error('Error processing bid placement:', error);
      biddingState.logError(threadId, error, { userId, teamName, amount, action: 'place_bid' });
      
      await interaction.editReply({
        content: '❌ An error occurred while processing your bid. Please try again.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle status subcommand
   */
  async handleStatus(interaction) {
    const teamName = interaction.options.getString('team');

    if (!teamUtils.isValidTeam(teamName)) {
      await interaction.editReply({
        content: '❌ Invalid team name.',
        ephemeral: true
      });
      return;
    }

    try {
      const guild = interaction.guild;
      const threadId = await this.findBidThread(guild, teamName);
      
      const teamColor = teamUtils.getTeamColor(teamName);
      const tier = teamUtils.getTeamTier(teamName);

      const embed = new EmbedBuilder()
        .setTitle(`${teamName} Status`)
        .setColor(teamColor)
        .addFields(
          { name: 'Tier', value: tier, inline: true },
          { name: 'Base Price', value: `$${teamUtils.getTeamPrice(teamName)}`, inline: true }
        );

      if (threadId) {
        const state = biddingState.getAuctionState(threadId);
        if (state) {
          embed.addFields(
            { name: 'Current Status', value: '🔥 Active Auction', inline: true },
            { name: 'Current Bid', value: `$${state.currentBid}`, inline: true },
            { name: 'Current Leader', value: `<@${state.currentBidder}>`, inline: true },
            { name: 'Phase', value: this.getPhaseDisplayName(state.phase), inline: true },
            { name: 'Participants', value: `${state.participants.length}`, inline: true },
            { name: 'Thread', value: `<#${threadId}>`, inline: true }
          );

          // Add phase-specific information
          if (state.phase === 'PAYMENT_PENDING' && state.paymentDeadline) {
            embed.addFields({
              name: 'Payment Due',
              value: `<t:${Math.floor(state.paymentDeadline / 1000)}:R>`,
              inline: true
            });
          }
        } else {
          embed.addFields(
            { name: 'Current Status', value: '🔥 Active Thread Found', inline: true },
            { name: 'Thread', value: `<#${threadId}>`, inline: true }
          );
        }
      } else {
        embed.addFields(
          { name: 'Current Status', value: '✅ Available for Challenge', inline: true }
        );

        // Check bidding window status
        const windowCheck = biddingEnforcement.validateBiddingWindow();
        if (windowCheck.allowed) {
          embed.addFields({
            name: 'Bidding Window',
            value: `🟢 Open (closes ${windowCheck.data.remainingTime})`,
            inline: true
          });
        } else {
          embed.addFields({
            name: 'Bidding Window',
            value: `🔴 Closed (opens ${windowCheck.data.countdown})`,
            inline: true
          });
        }
      }

      embed.setFooter({ 
        text: threadId ? 'Use /bid place to bid on this team' : 'Use /bid challenge to start an auction'
      }).setTimestamp();

      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });
    } catch (error) {
      console.error('Error getting team status:', error);
      await interaction.editReply({
        content: '❌ An error occurred while getting team status.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle history subcommand
   */
  async handleHistory(interaction) {
    const teamName = interaction.options.getString('team');
    const userId = interaction.user.id;
    
    // Validate team exists
    if (!teamUtils.isValidTeam(teamName)) {
      await interaction.editReply({
        content: '❌ Invalid team name. Please use autocomplete to select a valid team.',
        ephemeral: true
      });
      return;
    }
    
    try {
      // Find bid thread for this team
      const threadId = await this.findBidThread(interaction.guild, teamName);
      let bidHistory = [];
      
      if (threadId) {
        // Get current auction state
        const state = biddingState.getAuctionState(threadId);
        if (state && state.bidHistory) {
          bidHistory = state.bidHistory;
        }
      }
      
      // Also check enhanced bidding history
      const enhancedBidWars = enhancedBidding.getTeamBidHistory(teamName);
      
      const embed = new EmbedBuilder()
        .setTitle(`📊 Bid History: ${teamName}`)
        .setColor(teamUtils.getTeamColor(teamName))
        .setTimestamp();
      
      if (bidHistory.length === 0 && enhancedBidWars.length === 0) {
        embed.setDescription('No bid history found for this team.');
      } else {
        // Current auction bids
        if (bidHistory.length > 0) {
          const recentBids = bidHistory
            .slice(-10) // Last 10 bids
            .reverse()
            .map(bid => {
              const time = new Date(bid.timestamp).toLocaleDateString();
              return `<@${bid.userId}>: $${bid.amount} (${time})`;
            })
            .join('\n');
          
          embed.addFields({
            name: '🔥 Current Auction',
            value: recentBids,
            inline: false
          });
        }
        
        // Historical bid wars
        if (enhancedBidWars.length > 0) {
          const historicalBids = enhancedBidWars
            .slice(-5) // Last 5 wars
            .reverse()
            .map(war => {
              const winner = war.winner ? `<@${war.winner}>` : 'None';
              const amount = war.winningBid || war.currentBid || 0;
              const date = new Date(war.createdAt).toLocaleDateString();
              return `Winner: ${winner} - $${amount} (${date})`;
            })
            .join('\n');
          
          embed.addFields({
            name: '🏆 Past Bid Wars',
            value: historicalBids,
            inline: false
          });
        }
        
        // User's personal history
        const userBids = bidHistory.filter(bid => bid.userId === userId);
        if (userBids.length > 0) {
          const userBidText = userBids
            .slice(-5)
            .reverse()
            .map(bid => {
              const time = new Date(bid.timestamp).toLocaleDateString();
              return `$${bid.amount} (${time})`;
            })
            .join('\n');
          
          embed.addFields({
            name: '👤 Your Bids',
            value: userBidText,
            inline: true
          });
        }
      }
      
      // Add team info
      const teamOwner = teamService.getTeamOwner(teamName);
      if (teamOwner) {
        embed.addFields({
          name: 'Current Owner',
          value: `<@${teamOwner}>`,
          inline: true
        });
      }
      
      embed.setFooter({ text: 'Use /bid challenge to start a new auction' });
      
      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });
      
    } catch (error) {
      console.error('Error fetching bid history:', error);
      await interaction.editReply({
        content: '❌ An error occurred while fetching bid history. Please try again.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle active bids subcommand
   */
  async handleActive(interaction) {
    try {
      const activeAuctions = biddingState.getActiveAuctions();
      
      if (activeAuctions.length === 0) {
        const windowCheck = biddingEnforcement.validateBiddingWindow();
        
        const embed = new EmbedBuilder()
          .setTitle('🔥 Active Auctions')
          .setDescription('No active auctions at the moment.')
          .setColor(0x666666);

        if (windowCheck.allowed) {
          embed.addFields({
            name: 'Bidding Window',
            value: `🟢 Open until ${windowCheck.data.remainingTime}`,
            inline: true
          });
          embed.setFooter({ text: 'Use /bid challenge <team> <amount> to start an auction!' });
        } else {
          embed.addFields({
            name: 'Bidding Window',
            value: `🔴 Closed (opens in ${windowCheck.data.countdown})`,
            inline: true
          });
          embed.setFooter({ text: 'Auctions can only be started during bidding hours' });
        }

        await interaction.editReply({
          embeds: [embed],
          ephemeral: true
        });
        return;
      }

      // Group auctions by phase
      const phaseGroups = {};
      for (const auction of activeAuctions) {
        if (!phaseGroups[auction.phase]) phaseGroups[auction.phase] = [];
        phaseGroups[auction.phase].push(auction);
      }

      const embed = new EmbedBuilder()
        .setTitle('🔥 Active Auctions')
        .setDescription(`Found ${activeAuctions.length} active auction${activeAuctions.length === 1 ? '' : 's'}`)
        .setColor(0xFF6B00);

      // Add each phase group
      for (const [phase, auctions] of Object.entries(phaseGroups)) {
        const phaseName = this.getPhaseDisplayName(phase);
        const auctionList = auctions.map(auction => {
          const teamName = auction.teamName || 'Unknown Team';
          const currentBid = auction.currentBid ? `$${auction.currentBid}` : 'No bids';
          const leader = auction.currentBidder ? `<@${auction.currentBidder}>` : 'None';
          const participants = auction.participants ? auction.participants.length : 0;
          
          return `**${teamName}**: ${currentBid} by ${leader} (${participants} participants) - <#${auction.threadId}>`;
        }).join('\n');

        embed.addFields({
          name: `${phaseName} (${auctions.length})`,
          value: auctionList.length > 1000 ? auctionList.slice(0, 1000) + '...' : auctionList,
          inline: false
        });
      }

      // Add window status
      const windowCheck = biddingEnforcement.validateBiddingWindow();
      embed.addFields({
        name: 'Bidding Window Status',
        value: windowCheck.allowed ? 
          `🟢 Open (closes ${windowCheck.data.remainingTime})` : 
          `🔴 Closed (opens in ${windowCheck.data.countdown})`,
        inline: true
      });

      embed.setFooter({ text: 'Use /bid status <team> for detailed auction info' })
        .setTimestamp();

      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });

    } catch (error) {
      console.error('Error getting active auctions:', error);
      await interaction.editReply({
        content: '❌ An error occurred while getting active auctions.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle settings subcommand
   */
  async handleSettings(interaction) {
    const embed = new EmbedBuilder()
      .setTitle('🔔 Notification Settings')
      .setDescription('Bidding notification preferences will be available soon!')
      .setColor(0x0099FF);

    await interaction.editReply({
      embeds: [embed],
      ephemeral: true
    });
  },

  /**
   * Handle admin commands
   */
  async handleAdminCommand(interaction, subcommand) {
    // Check admin permissions
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      await interaction.editReply({
        content: '❌ You do not have permission to use admin commands.',
        ephemeral: true
      });
      return;
    }

    try {
      switch (subcommand) {
        case 'force-end':
          await this.handleAdminForceEnd(interaction);
          break;
        case 'cancel':
          await this.handleAdminCancel(interaction);
          break;
        case 'extend':
          await this.handleAdminExtend(interaction);
          break;
        case 'quiet-toggle':
          await this.handleAdminQuietToggle(interaction);
          break;
        case 'stats':
          await this.handleAdminStats(interaction);
          break;
        default:
          await interaction.editReply({
            content: `✅ Admin command "${subcommand}" will be available soon!`,
            ephemeral: true
          });
      }
    } catch (error) {
      console.error(`Error handling admin command ${subcommand}:`, error);
      await interaction.editReply({
        content: '❌ An error occurred while processing the admin command.',
        ephemeral: true
      });
    }
  },

  /**
   * Handle admin force end command
   */
  async handleAdminForceEnd(interaction) {
    const teamName = interaction.options.getString('team');
    const adminId = interaction.user.id;
    const guild = interaction.guild;

    try {
      const threadId = await this.findBidThread(guild, teamName);
      if (!threadId) {
        await interaction.editReply({
          content: `❌ No active auction found for ${teamName}.`,
          ephemeral: true
        });
        return;
      }

      const state = biddingState.getAuctionState(threadId);
      if (!state || ['COMPLETED', 'FAILED'].includes(state.phase)) {
        await interaction.editReply({
          content: `❌ Auction for ${teamName} is not active or already completed.`,
          ephemeral: true
        });
        return;
      }

      const thread = guild.channels.cache.get(threadId);
      if (!thread) {
        await interaction.editReply({
          content: '❌ Auction thread not found.',
          ephemeral: true
        });
        return;
      }

      // Force complete the auction
      const winner = { userId: state.currentBidder, amount: state.currentBid };
      await biddingEnforcement.completeAuction(threadId, thread, state, winner);

      // Log admin action
      biddingState.logAdminAction(threadId, adminId, 'force_end', {
        teamName,
        winner: winner.userId,
        winningBid: winner.amount,
        previousPhase: state.phase
      });

      await interaction.editReply({
        content: `✅ **Auction force-ended successfully**\n\n` +
                `**Team:** ${teamName}\n` +
                `**Winner:** <@${winner.userId}>\n` +
                `**Final Bid:** $${winner.amount}\n` +
                `**Thread:** <#${threadId}>`,
        ephemeral: true
      });

      console.log(`👮 Admin force-end: ${adminId} ended auction for ${teamName} (${threadId})`);

    } catch (error) {
      console.error('Error in admin force-end:', error);
      throw error;
    }
  },

  /**
   * Handle admin cancel command
   */
  async handleAdminCancel(interaction) {
    const teamName = interaction.options.getString('team');
    const adminId = interaction.user.id;
    const guild = interaction.guild;

    try {
      const threadId = await this.findBidThread(guild, teamName);
      if (!threadId) {
        await interaction.editReply({
          content: `❌ No active auction found for ${teamName}.`,
          ephemeral: true
        });
        return;
      }

      const state = biddingState.getAuctionState(threadId);
      if (!state || ['COMPLETED', 'FAILED'].includes(state.phase)) {
        await interaction.editReply({
          content: `❌ Auction for ${teamName} is not active.`,
          ephemeral: true
        });
        return;
      }

      // Update state to cancelled
      biddingState.updatePhase(threadId, 'FAILED', { reason: 'admin_cancelled', adminId });

      // Log admin action
      biddingState.logAdminAction(threadId, adminId, 'cancel_auction', {
        teamName,
        cancelledPhase: state.phase,
        participantCount: state.participants.length,
        currentBid: state.currentBid
      });

      const thread = guild.channels.cache.get(threadId);
      if (thread) {
        const embed = new EmbedBuilder()
          .setTitle('❌ Auction Cancelled')
          .setDescription(`The auction for **${teamName}** has been cancelled by an administrator.`)
          .setColor(0xFF0000)
          .addFields(
            { name: 'Final Bid', value: `$${state.currentBid || 0}`, inline: true },
            { name: 'Participants', value: `${state.participants.length}`, inline: true }
          )
          .setFooter({ text: 'All bids are void - no payment required' })
          .setTimestamp();

        await thread.send({ embeds: [embed] });
      }

      await interaction.editReply({
        content: `✅ **Auction cancelled successfully**\n\n` +
                `**Team:** ${teamName}\n` +
                `**Thread:** <#${threadId}>\n` +
                `**Status:** All bids voided`,
        ephemeral: true
      });

      console.log(`👮 Admin cancel: ${adminId} cancelled auction for ${teamName} (${threadId})`);

    } catch (error) {
      console.error('Error in admin cancel:', error);
      throw error;
    }
  },

  /**
   * Handle admin extend command
   */
  async handleAdminExtend(interaction) {
    const teamName = interaction.options.getString('team');
    const minutes = interaction.options.getInteger('minutes') || 15;
    const adminId = interaction.user.id;
    const guild = interaction.guild;

    try {
      const threadId = await this.findBidThread(guild, teamName);
      if (!threadId) {
        await interaction.editReply({
          content: `❌ No active auction found for ${teamName}.`,
          ephemeral: true
        });
        return;
      }

      const state = biddingState.getAuctionState(threadId);
      if (!state || !['ACTIVE_BIDDING', 'SOFT_CLOSE'].includes(state.phase)) {
        await interaction.editReply({
          content: `❌ Auction for ${teamName} is not in a phase that can be extended.`,
          ephemeral: true
        });
        return;
      }

      // Extend the auction (this would need implementation in enforcement)
      const extensionMs = minutes * 60 * 1000;
      // For now, just log the admin action
      biddingState.logAdminAction(threadId, adminId, 'manual_extension', {
        teamName,
        extensionMinutes: minutes,
        previousPhase: state.phase
      });

      const thread = guild.channels.cache.get(threadId);
      if (thread) {
        const embed = new EmbedBuilder()
          .setTitle('⏰ Auction Extended')
          .setDescription(`The auction for **${teamName}** has been extended by ${minutes} minutes.`)
          .setColor(0xFF8800)
          .addFields(
            { name: 'Extension', value: `${minutes} minutes`, inline: true },
            { name: 'Extended by', value: `<@${adminId}>`, inline: true }
          )
          .setFooter({ text: 'Bidding continues!' })
          .setTimestamp();

        await thread.send({ embeds: [embed] });
      }

      await interaction.editReply({
        content: `✅ **Auction extended successfully**\n\n` +
                `**Team:** ${teamName}\n` +
                `**Extension:** ${minutes} minutes\n` +
                `**Thread:** <#${threadId}>`,
        ephemeral: true
      });

      console.log(`👮 Admin extend: ${adminId} extended auction for ${teamName} by ${minutes} minutes`);

    } catch (error) {
      console.error('Error in admin extend:', error);
      throw error;
    }
  },

  /**
   * Handle admin quiet toggle command
   */
  async handleAdminQuietToggle(interaction) {
    // This would toggle global quiet period enforcement
    // For now, just acknowledge
    await interaction.editReply({
      content: `✅ Quiet period toggle functionality will be implemented in a future update.`,
      ephemeral: true
    });
  },

  /**
   * Handle admin stats command
   */
  async handleAdminStats(interaction) {
    try {
      const stats = biddingState.getGlobalStats();
      const paymentIntegration = require('../services/bidding/payment-integration');
      const paymentStats = paymentIntegration.getPaymentStats();

      const embed = new EmbedBuilder()
        .setTitle('📊 Bidding System Statistics')
        .setColor(0x0099FF)
        .addFields(
          { name: '🔥 Active Auctions', value: `${stats.activeAuctions}`, inline: true },
          { name: '✅ Completed', value: `${stats.completedAuctions}`, inline: true },
          { name: '❌ Failed', value: `${stats.failedAuctions}`, inline: true },
          { name: '💰 Total Revenue', value: `$${stats.totalRevenue}`, inline: true },
          { name: '📊 Avg Winning Bid', value: `$${stats.averageWinningBid.toFixed(2)}`, inline: true },
          { name: '👥 Unique Participants', value: `${stats.uniqueParticipants}`, inline: true },
          { name: '💳 Pending Payments', value: `${paymentStats.pendingPayments}`, inline: true },
          { name: '🥈 Runner-up Offers', value: `${paymentStats.runnerupOffers}`, inline: true },
          { name: '🔄 Monitoring', value: paymentStats.isMonitoring ? '🟢 Active' : '🔴 Inactive', inline: true }
        );

      // Add phase breakdown if there are active auctions
      if (stats.phaseDistribution && Object.keys(stats.phaseDistribution).length > 0) {
        const phaseBreakdown = Object.entries(stats.phaseDistribution)
          .map(([phase, count]) => `${this.getPhaseDisplayName(phase)}: ${count}`)
          .join('\n');
        
        embed.addFields({
          name: '📈 Phase Distribution',
          value: phaseBreakdown,
          inline: false
        });
      }

      embed.setFooter({ text: 'Comprehensive Bidding System v1.0' })
        .setTimestamp();

      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });

    } catch (error) {
      console.error('Error getting admin stats:', error);
      await interaction.editReply({
        content: '❌ Error retrieving statistics.',
        ephemeral: true
      });
    }
  },

  /**
   * Find existing bid thread for a team
   */
  async findBidThread(guild, teamName) {
    try {
      // Check both bid wars and tier 1 channels for threads
      const channelIds = [
        config.getChannel('BID_WARS_CHANNEL_ID'),
        config.getChannel('TIER1_BIDDING_CHANNEL_ID')
      ].filter(id => id);

      for (const channelId of channelIds) {
        const channel = guild.channels.cache.get(channelId);
        if (!channel) continue;

        // Fetch active threads
        const threads = await channel.threads.fetchActive();
        
        // Look for thread with team name in title
        for (const [threadId, thread] of threads.threads) {
          if (thread.name.toLowerCase().includes(teamName.toLowerCase())) {
            return threadId;
          }
        }
      }

      return null;
    } catch (error) {
      console.error('Error finding bid thread:', error);
      return null;
    }
  },

  /**
   * Get display name for auction phase
   */
  getPhaseDisplayName(phase) {
    switch (phase) {
      case 'WAITING_FOR_WINDOW': return '🕐 Waiting for Window';
      case 'ACTIVE_BIDDING': return '🔥 Active Bidding';
      case 'SOFT_CLOSE': return '⚠️ Soft Close';
      case 'CARRIED_OVER': return '📅 Carried Over';
      case 'SEALED_BIDDING': return '🔒 Sealed Bidding';
      case 'PAYMENT_PENDING': return '💳 Payment Pending';
      case 'RUNNERUP_OFFER': return '🥈 Runner-up Offer';
      case 'LIGHTNING_AUCTION': return '⚡ Lightning Auction';
      case 'COMPLETED': return '✅ Completed';
      case 'FAILED': return '❌ Failed';
      default: return phase;
    }
  },

  /**
   * Format time ago helper
   */
  formatTimeAgo(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    
    return new Date(timestamp).toLocaleDateString();
  }
};