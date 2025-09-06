const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const walletService = require('../services/wallet');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('prizepool')
    .setDescription('View prize pool information')
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('View current prize pool total and contributors')
    ),

  async execute(interaction) {
    try {
      await interaction.deferReply();
      await this.handleView(interaction);
    } catch (error) {
      console.error('Error in prizepool command:', error);
      
      // Safe error response handling
      try {
        const errorMessage = {
          content: 'An error occurred while processing your request.',
          flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
          console.error('Cannot send error message - interaction already replied');
        } else if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else {
          await interaction.reply(errorMessage);
        }
      } catch (errorResponseError) {
        console.error('Failed to send error message to user:', errorResponseError);
      }
    }
  },

  async handleView(interaction) {
    const total = walletService.getPrizePoolTotal();
    const recentContributions = walletService.getRecentContributions(5);
    const topContributors = walletService.getContributionsByUser().slice(0, 10);

    const embed = new EmbedBuilder()
      .setTitle('🏆 Prize Pool')
      .setDescription(`**Total: $${total}**\n\n*All team claims, bid wars, and dev shop purchases contribute to the prize pool!*`)
      .setColor(0xffd700)
      .setTimestamp();

    if (topContributors.length > 0) {
      const leaderboard = topContributors.map((contributor, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
        return `${medal} <@${contributor.userId}> - $${contributor.total}`;
      }).join('\n');

      embed.addFields({
        name: '📊 Top Contributors',
        value: leaderboard,
        inline: false
      });
    }

    if (recentContributions.length > 0) {
      const recentList = recentContributions.map(contribution => {
        const teamInfo = contribution.teamKey ? ` (${contribution.teamKey})` : '';
        return `• <@${contribution.userId}> - $${contribution.amount} (${contribution.reason}${teamInfo}) ${contribution.timeAgo}`;
      }).join('\n');

      embed.addFields({
        name: '📜 Recent Contributions',
        value: recentList,
        inline: false
      });
    }

    if (total === 0) {
      embed.addFields({
        name: 'Get Started!',
        value: 'The prize pool grows with every team claim and dev shop purchase. Use `/team store` to claim a team or `/shop view` to make purchases!',
        inline: false
      });
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    await interaction.editReply({ embeds: [embed] });

    // Update the pot totals channel display
    await walletService.updatePrizePoolDisplay(interaction.guild);
  }
};