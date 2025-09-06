const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const biddingService = require('../services/bidding');
const teamService = require('../services/teams');
const walletService = require('../services/wallet');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('bid')
    .setDescription('Bidding system commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('start')
        .setDescription('Start a bid war for a team (Tier 1 only)')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to start bidding on')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('place')
        .setDescription('Place a bid on an active bid war')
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
            .setDescription('Bid amount in dollars')
            .setRequired(true)
            .setMinValue(1)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('status')
        .setDescription('Check status of active bid wars')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Specific team to check (optional)')
            .setRequired(false)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('close')
        .setDescription('Close an active bid war (Commissioner only)')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to close bidding for')
            .setRequired(true)
            .setAutocomplete(true)
        )
    ),

  async autocomplete(interaction) {
    const focusedValue = interaction.options.getFocused();
    const subcommand = interaction.options.getSubcommand();
    
    if (subcommand === 'start') {
      // Show only Tier 1 teams for starting bids
      const teamsData = teamService.getAllTeamsWithStatus();
      const t1Teams = teamsData.T1?.teams || [];
      
      const filtered = t1Teams
        .filter(team => team.name.toLowerCase().includes(focusedValue.toLowerCase()))
        .map(team => ({
          name: `${team.name} ${team.available ? '(Available)' : '(Claimed)'}`,
          value: team.name
        }));

      await interaction.respond(filtered.slice(0, 25));
    } else {
      // Show active bid wars
      const activeBids = biddingService.getActiveBids();
      const filtered = Object.keys(activeBids)
        .filter(teamName => teamName.toLowerCase().includes(focusedValue.toLowerCase()))
        .map(teamName => {
          const bid = activeBids[teamName];
          return {
            name: `${teamName} - $${bid.currentBid} (${biddingService.formatTimeRemaining(bid.expiresAt)})`,
            value: teamName
          };
        });

      await interaction.respond(filtered.slice(0, 25));
    }
  },

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    // Check for commissioner permissions on close command
    if (subcommand === 'close') {
      const commissionerRoleId = config.getCommissionerRoleId();
      if (!interaction.member || !interaction.member.roles || !interaction.member.roles.cache.has(commissionerRoleId)) {
        await interaction.reply({
          content: '❌ Only commissioners can close bid wars.',
          ephemeral: true
        });
        return;
      }
    }

    await interaction.deferReply({ ephemeral: subcommand !== 'status' });

    try {
      switch (subcommand) {
        case 'start':
          await this.handleStart(interaction);
          break;
        case 'place':
          await this.handlePlace(interaction);
          break;
        case 'status':
          await this.handleStatus(interaction);
          break;
        case 'close':
          await this.handleClose(interaction);
          break;
      }
    } catch (error) {
      console.error('Error in bid command:', error);
      await interaction.editReply({
        content: 'An error occurred while processing your request.',
        ephemeral: true
      });
    }
  },

  async handleStart(interaction) {
    const teamName = interaction.options.getString('team');
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Validate team
    const tier = teamService.getTeamTier(teamName);
    if (!tier) {
      await interaction.editReply({
        content: '❌ Invalid team name.',
        ephemeral: true
      });
      return;
    }

    // Only allow Tier 1 for manual bid starts
    if (tier !== 'T1') {
      await interaction.editReply({
        content: '❌ Manual bid wars can only be started for Tier 1 teams. Use `/team claim` for other tiers.',
        ephemeral: true
      });
      return;
    }

    // Check if bid already active
    const existingBid = biddingService.getBidStatus(teamName);
    if (existingBid) {
      await interaction.editReply({
        content: `❌ Bid war already active for ${teamName}. Check <#${existingBid.threadId}>`,
        ephemeral: true
      });
      return;
    }

    // Start bid war
    const result = await biddingService.startBidWar(teamName, userId, guild, 'TIER1_BIDDING');
    
    if (result.success) {
      const thread = guild.channels.cache.get(result.threadId);
      if (thread) {
        await thread.send(
          `🔥 **Tier 1 Bid War Started!**\n\n` +
          `Team: **${teamName}**\n` +
          `Started by: <@${userId}>\n` +
          `Starting bid: $${result.bidData.startPrice}\n` +
          `Minimum increment: $${result.bidData.minIncrement}\n` +
          `Timeout: ${result.bidData.timeoutHours} hours\n\n` +
          `Use \`/bid place team:${teamName} amount:X\` to place your bid!`
        );
      }

      await interaction.editReply({
        content: `🔥 Bid war started for **${teamName}**! Check <#${result.threadId}> to participate.\n\nStarting bid: $${result.bidData.startPrice}`,
        ephemeral: true
      });
    } else {
      await interaction.editReply({
        content: `❌ Failed to start bid war: ${result.error}`,
        ephemeral: true
      });
    }
  },

  async handlePlace(interaction) {
    const teamName = interaction.options.getString('team');
    const amount = interaction.options.getInteger('amount');
    const userId = interaction.user.id;

    // Check if bid exists
    const bidData = biddingService.getBidStatus(teamName);
    if (!bidData) {
      await interaction.editReply({
        content: `❌ No active bid war for ${teamName}.`,
        ephemeral: true
      });
      return;
    }

    // Place bid
    const result = await biddingService.placeBid(teamName, userId, amount);
    
    if (result.success) {
      // Update thread with new bid
      const thread = interaction.guild.channels.cache.get(bidData.threadId);
      if (thread) {
        await thread.send(
          `💰 **New Bid!**\n\n` +
          `<@${userId}> bid **$${amount}**\n` +
          `Time remaining: ${biddingService.formatTimeRemaining(result.expiresAt)}\n` +
          `Next minimum bid: $${result.currentBid + bidData.minIncrement}`
        );
      }

      await interaction.editReply({
        content: `✅ Bid placed successfully!\n\n` +
        `Team: **${teamName}**\n` +
        `Your bid: **$${amount}**\n` +
        `Time remaining: ${biddingService.formatTimeRemaining(result.expiresAt)}`,
        ephemeral: true
      });
    } else {
      await interaction.editReply({
        content: `❌ ${result.error}`,
        ephemeral: true
      });
    }
  },

  async handleStatus(interaction) {
    const teamName = interaction.options.getString('team');
    
    if (teamName) {
      // Show specific team status
      const bidData = biddingService.getBidStatus(teamName);
      if (!bidData) {
        await interaction.editReply({
          content: `❌ No active bid war for ${teamName}.`,
          ephemeral: true
        });
        return;
      }

      const history = biddingService.formatBidHistory(teamName, 5);
      const embed = new EmbedBuilder()
        .setTitle(`🔥 Bid War: ${teamName}`)
        .setColor(0xff6600)
        .addFields(
          { name: 'Current Bid', value: `$${bidData.currentBid}`, inline: true },
          { name: 'Current Bidder', value: `<@${bidData.currentBidder}>`, inline: true },
          { name: 'Time Remaining', value: biddingService.formatTimeRemaining(bidData.expiresAt), inline: true },
          { name: 'Minimum Next Bid', value: `$${bidData.currentBid + bidData.minIncrement}`, inline: true },
          { name: 'Participants', value: `${bidData.participants.length}`, inline: true },
          { name: 'Thread', value: `<#${bidData.threadId}>`, inline: true }
        );

      if (history.length > 0) {
        embed.addFields({
          name: '📈 Recent Bids',
          value: history.map(bid => 
            `<@${bid.userId}> - $${bid.amount} (${bid.timeAgo})`
          ).join('\n'),
          inline: false
        });
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({ embeds: [embed] });
    } else {
      // Show all active bid wars
      const activeBids = biddingService.getActiveBids();
      
      if (Object.keys(activeBids).length === 0) {
        await interaction.editReply({
          content: '📊 No active bid wars currently.',
          ephemeral: true
        });
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle('🔥 Active Bid Wars')
        .setColor(0xff6600);

      Object.entries(activeBids).forEach(([teamName, bidData]) => {
        embed.addFields({
          name: teamName,
          value: `Current: $${bidData.currentBid} by <@${bidData.currentBidder}>\n` +
                `Time: ${biddingService.formatTimeRemaining(bidData.expiresAt)}\n` +
                `Thread: <#${bidData.threadId}>`,
          inline: true
        });
      });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({ embeds: [embed] });
    }
  },

  async handleClose(interaction) {
    const teamName = interaction.options.getString('team');
    const guild = interaction.guild;

    // Check if bid exists
    const bidData = biddingService.getBidStatus(teamName);
    if (!bidData) {
      await interaction.editReply({
        content: `❌ No active bid war for ${teamName}.`,
        ephemeral: true
      });
      return;
    }

    // Close the bid war
    const result = await biddingService.closeBidWar(teamName, guild, 'manual');
    
    if (result.success) {
      // Add to prize pool
      walletService.addToPrizePool(
        result.winner,
        result.winningBid,
        'Bid War Win',
        teamName
      );

      // Create receipt
      await walletService.createReceipt(guild, {
        userId: result.winner,
        amount: result.winningBid,
        type: 'Bid War Win',
        teamKey: teamName
      });

      // Update prize pool display
      await walletService.updatePrizePoolDisplay(guild);

      // Notify thread
      const thread = guild.channels.cache.get(result.threadId);
      if (thread) {
        await thread.send(
          `🏆 **BID WAR CLOSED**\n\n` +
          `Winner: <@${result.winner}>\n` +
          `Winning bid: **$${result.winningBid}**\n` +
          `Team: **${teamName}**\n\n` +
          `The winner has been assigned the team role and should upload payment proof.`
        );

        // Archive thread
        await thread.setArchived(true);
      }

      await interaction.editReply({
        content: `✅ Bid war for **${teamName}** closed successfully!\n\n` +
        `Winner: <@${result.winner}>\n` +
        `Winning bid: **$${result.winningBid}**`,
        ephemeral: true
      });
    } else {
      await interaction.editReply({
        content: `❌ Failed to close bid war: ${result.error}`,
        ephemeral: true
      });
    }
  }
};