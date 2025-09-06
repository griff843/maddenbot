const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const teamService = require('../services/teams');
const biddingService = require('../services/bidding');
const walletService = require('../services/wallet');
const { tierDisplay, getTierDisplay, getTierColor, teamUtils } = require('../data/teams');
const config = require('../config');
const { executeWithSafety, safeDeferReply } = require('../utils/interaction');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('team')
    .setDescription('Team management commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('store')
        .setDescription('View all teams organized by tier with prices and availability')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('claim')
        .setDescription('Claim a team')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to claim')
            .setRequired(true)
            .setAutocomplete(true)
        )
    ),

  async autocomplete(interaction) {
    const focusedValue = interaction.options.getFocused();
    const allTeams = teamService.getAllTeamsWithStatus();
    
    const availableTeams = [];
    Object.values(allTeams).forEach(tierData => {
      tierData.teams.forEach(team => {
        if (team.available && team.name.toLowerCase().includes(focusedValue.toLowerCase())) {
          availableTeams.push({
            name: `${team.name} (${tierData.tierInfo.bidOnly ? 'Bid Only' : '$' + team.price})`,
            value: team.name
          });
        }
      });
    });

    await interaction.respond(availableTeams.slice(0, 25));
  },

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    
    const requirements = {
      requireGuild: true,
      requireMember: true
    };

    await executeWithSafety(interaction, async (interaction) => {
      if (subcommand === 'store') {
        await this.handleStore(interaction);
      } else if (subcommand === 'claim') {
        await this.handleClaim(interaction);
      }
    }, { requirements, ephemeral: true });
  },

  async handleStore(interaction) {
    const teamsData = teamService.getAllTeamsWithStatus();
    
    // Create embeds for each tier
    const embeds = [];
    
    for (const [tier, data] of Object.entries(teamsData)) {
      const tierInfo = getTierDisplay(tier);
      const embed = new EmbedBuilder()
        .setTitle(`${tierInfo.emoji} ${tierInfo.name} (${tier}) - $${data.tierInfo.startPrice}`)
        .setDescription(tierInfo.description)
        .setColor(getTierColor(tier));

      const availableTeams = data.teams.filter(t => t.available);
      const claimedTeams = data.teams.filter(t => !t.available);

      if (availableTeams.length > 0) {
        embed.addFields({
          name: '✅ Available Teams',
          value: availableTeams.map(team => team.name).join('\n'),
          inline: true
        });
      }

      if (claimedTeams.length > 0) {
        embed.addFields({
          name: '❌ Claimed Teams',
          value: claimedTeams.map(team => `${team.name} - <@${team.owner}>`).join('\n'),
          inline: true
        });
      }

      // Add team logo as thumbnail for first team in tier
      if (data.teams.length > 0) {
        const firstTeamLogo = teamUtils.getTeamLogo(data.teams[0].name);
        if (firstTeamLogo) {
          embed.setThumbnail(firstTeamLogo);
        }
      }

      if (data.tierInfo.bidOnly) {
        embed.addFields({
          name: '⚠️ Bidding Required',
          value: `This tier requires bidding. Use buttons below to start a bid.`,
          inline: false
        });
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      embeds.push(embed);
    }

    // Create action row with buttons
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('team_claim_t2')
          .setLabel('Claim T2 Team')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('team_claim_t3')
          .setLabel('Claim T3 Team')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('team_claim_t4')
          .setLabel('Claim T4 Team')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('team_bid_t1')
          .setLabel('Bid T1 Team')
          .setStyle(ButtonStyle.Danger)
      );

    await interaction.editReply({
      embeds: embeds,
      components: [row]
    });
  },

  async handleClaim(interaction) {
    const teamName = interaction.options.getString('team');
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Check if team exists and get tier
    const tier = teamService.getTeamTier(teamName);
    if (!tier) {
      await interaction.editReply({
        content: '❌ Invalid team name. Please use autocomplete to select a valid team.',
        ephemeral: true
      });
      return;
    }

    // Check if team is available
    if (!teamService.isTeamAvailable(teamName)) {
      const currentOwner = teamService.getTeamOwnership()[teamName]?.ownerId;
      
      // Check if it's a tier 1 team (bid only)
      const tierInfo = teamService.getTierConfig(tier);
      if (tierInfo.bidOnly) {
        // Start bid war for Tier 1
        const result = await biddingService.startBidWar(teamName, userId, guild, 'TIER1_BIDDING');
        if (result.success) {
          await interaction.editReply({
            content: `🔥 Bid war started for ${teamName}! Check <#${result.threadId}> to participate.`,
            ephemeral: true
          });
        } else {
          await interaction.editReply({
            content: `❌ Failed to start bid war: ${result.error}`,
            ephemeral: true
          });
        }
        return;
      }

      // For other tiers, start automatic bid war
      const result = await biddingService.startBidWar(teamName, userId, guild, 'BID_WARS');
      if (result.success) {
        const thread = guild.channels.cache.get(result.threadId);
        if (thread) {
          await thread.send(`🔥 **Bid War Started!**\n\n<@${userId}> wants to claim ${teamName} but it's owned by <@${currentOwner}>!\n\nStarting bid: $${result.bidData.startPrice}\nCurrent bidder: <@${userId}>\nMinimum increment: $${result.bidData.minIncrement}\n\nUse \`/bid\` commands to participate!`);
        }
        
        await interaction.editReply({
          content: `🔥 ${teamName} is claimed by <@${currentOwner}>! Bid war started in <#${result.threadId}>`,
          ephemeral: true
        });
      } else {
        await interaction.editReply({
          content: `❌ ${teamName} is already claimed by <@${currentOwner}> and cannot start bid war: ${result.error}`,
          ephemeral: true
        });
      }
      return;
    }

    // Check if it's a Tier 1 team (bid only)
    const tierInfo = teamService.getTierConfig(tier);
    if (tierInfo.bidOnly) {
      await interaction.editReply({
        content: `❌ ${teamName} is a Tier 1 team and requires bidding. Use the "Bid T1 Team" button or start a bid war.`,
        ephemeral: true
      });
      return;
    }

    // Attempt to claim the team
    const result = await teamService.claimTeam(userId, teamName, guild);
    
    if (result.success) {
      // Add to prize pool
      const contribution = walletService.addToPrizePool(
        userId, 
        result.price, 
        'Team Claim', 
        result.teamName
      );

      // Create receipt
      await walletService.createReceipt(guild, {
        userId: userId,
        amount: result.price,
        type: 'Team Claim',
        teamKey: result.teamName
      });

      // Update prize pool display
      await walletService.updatePrizePoolDisplay(guild);

      // Success response
      const { teamUtils } = require('../data/teams');
      const teamEmoji = teamUtils.getTeamEmoji(result.teamName);
      const teamLogo = teamUtils.getTeamLogo(result.teamName);
      
      const embed = new EmbedBuilder()
        .setTitle('🏈 Team Claimed Successfully!')
        .setDescription(`You have claimed ${teamEmoji} **${result.teamName}**`)
        .addFields(
          { name: 'Tier', value: result.tier, inline: true },
          { name: 'Price', value: `$${result.price}`, inline: true },
          { name: 'Role Assigned', value: teamService.generateRoleName(result.teamName), inline: true }
        )
        .setColor(teamUtils.getTeamColor(result.teamName))
        .setThumbnail(teamLogo)
        .setTimestamp();

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });

      // Update team list (this would need to be implemented)
      // await this.updateTeamListChannel(guild);
    } else {
      await interaction.editReply({
        content: `❌ Failed to claim team: ${result.error}`,
        ephemeral: true
      });
    }
  },

  // Button interaction handler
  async handleButton(interaction) {
    if (!interaction.customId.startsWith('team_')) return;

    const deferred = await safeDeferReply(interaction, { ephemeral: true });
    if (!deferred) return;
    
    try {
      const action = interaction.customId.split('_')[1]; // claim or bid
      const tier = interaction.customId.split('_')[2].toUpperCase(); // t1, t2, etc

      if (action === 'claim') {
        // Show team selection for claiming
        await this.showTeamSelection(interaction, tier, false);
      } else if (action === 'bid') {
        // Show team selection for bidding
        await this.showTeamSelection(interaction, tier, true);
      }
    } catch (error) {
      console.error('Error in team button handler:', error);
      await interaction.editReply({
        content: 'An error occurred while processing this button interaction.',
        flags: 64 // EPHEMERAL flag
      });
    }
  },

  async showTeamSelection(interaction, tier, isBidding) {
    const teamsData = teamService.getAllTeamsWithStatus();
    const tierData = teamsData[tier];
    
    if (!tierData) {
      await interaction.editReply({
        content: '❌ Invalid tier selected.',
        ephemeral: true
      });
      return;
    }

    const availableTeams = isBidding ? 
      tierData.teams : // For bidding, show all teams (even claimed ones can start bid wars)
      tierData.teams.filter(t => t.available); // For claiming, only available

    if (availableTeams.length === 0) {
      await interaction.editReply({
        content: `❌ No ${isBidding ? '' : 'available '}teams in ${tier}.`,
        ephemeral: true
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(`Select ${tier} Team to ${isBidding ? 'Bid On' : 'Claim'}`)
      .setDescription(`Price: $${tierData.tierInfo.startPrice}`)
      .setColor(getTierColor(tier));

    // Create selection menu or buttons based on number of teams
    // For now, just list the teams
    embed.addFields({
      name: 'Available Teams',
      value: availableTeams.map(team => 
        `${team.name} ${team.available ? '✅' : `❌ (owned by <@${team.owner}>)`}`
      ).join('\n'),
      inline: false
    });

    embed.addFields({
      name: 'Instructions',
      value: `Use \`/team claim <team_name>\` to ${isBidding ? 'start bidding' : 'claim'} a specific team.`,
      inline: false
    });

    await interaction.editReply({
      embeds: [embed],
      ephemeral: true
    });
  }
};