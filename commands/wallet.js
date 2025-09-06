const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const walletService = require('../services/wallet');
const teamService = require('../services/teams');
const config = require('../config');
const { executeWithSafety } = require('../utils/interaction');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('wallet')
    .setDescription('View your spending and contribution information')
    .addSubcommand(subcommand =>
      subcommand
        .setName('me')
        .setDescription('View your personal wallet information')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('user')
        .setDescription('View another user\'s wallet information (Commissioner only)')
        .addUserOption(option =>
          option
            .setName('target')
            .setDescription('User to view wallet for')
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    const commissionerRoleId = config.getCommissionerRoleId();
    
    // Set requirements based on subcommand
    const requirements = {
      requireGuild: true,
      requireMember: subcommand === 'user',
      requireRole: subcommand === 'user' ? commissionerRoleId : null,
      roleErrorMessage: '❌ Only commissioners can view other users\' wallets.'
    };

    await executeWithSafety(interaction, async (interaction) => {
      if (subcommand === 'me') {
        await this.handleMe(interaction);
      } else if (subcommand === 'user') {
        await this.handleUser(interaction);
      }
    }, { requirements, ephemeral: true });
  },

  async handleMe(interaction) {
    const userId = interaction.user.id;
    await this.showWalletInfo(interaction, userId, interaction.user);
  },

  async handleUser(interaction) {
    const targetUser = interaction.options.getUser('target');
    await this.showWalletInfo(interaction, targetUser.id, targetUser);
  },

  async showWalletInfo(interaction, userId, userObject) {
    const walletData = walletService.generateWalletSummary(userId);
    const userTeam = teamService.getUserTeam(userId);
    const { teamUtils } = require('../data/teams');
    
    const embed = new EmbedBuilder()
      .setTitle(`💰 Wallet - ${userObject.displayName || userObject.username}`)
      .setThumbnail(userObject.displayAvatarURL())
      .setColor(0x00ff00);

    // Current team info
    if (userTeam) {
      const tier = teamService.getTeamTier(userTeam);
      const teamEmoji = teamUtils.getTeamEmoji(userTeam);
      const teamLogo = teamUtils.getTeamLogo(userTeam);
      
      embed.addFields({
        name: '🏈 Current Team',
        value: `${teamEmoji} ${userTeam} (${tier})`,
        inline: true
      });
      
      if (teamLogo) {
        embed.setThumbnail(teamLogo);
      }
    } else {
      embed.addFields({
        name: '🏈 Current Team',
        value: 'No team claimed',
        inline: true
      });
    }

    // Spending breakdown
    embed.addFields(
      {
        name: '💸 Team Cost',
        value: `$${walletData.teamCost}`,
        inline: true
      },
      {
        name: '🏪 Dev Shop Spending',
        value: `$${walletData.devShopSpending}`,
        inline: true
      },
      {
        name: '📊 Total Spending',
        value: `$${walletData.totalSpending}`,
        inline: true
      },
      {
        name: '🏆 Prize Pool Contributions',
        value: `$${walletData.contributions}`,
        inline: true
      }
    );

    // Recent purchases
    if (walletData.purchases && walletData.purchases.length > 0) {
      const recentPurchases = walletData.purchases
        .slice(-5)
        .reverse()
        .map(p => {
          const timeAgo = walletService.formatTimeAgo(p.timestamp);
          const playerInfo = p.playerName ? ` (${p.playerName})` : '';
          return `${p.itemLabel}${playerInfo} - $${p.price} (${timeAgo})`;
        })
        .join('\n');

      embed.addFields({
        name: '🛒 Recent Dev Shop Purchases',
        value: recentPurchases,
        inline: false
      });
    }

    // Purchase limits info
    if (userTeam) {
      const tier = teamService.getTeamTier(userTeam);
      const { DevShopService } = require('../data/devshop');
      const devShop = new DevShopService();
      const { loadData } = require('../services/storage');
      const purchases = loadData('purchases') || [];
      
      const availableItems = devShop.getItemsForTier(tier);
      const limitsReached = availableItems.filter(item => {
        const remaining = devShop.getRemainingAllowance(item.key, tier, userTeam, purchases);
        return remaining === 0;
      });

      if (limitsReached.length > 0) {
        embed.addFields({
          name: '🚫 Maxed Out Items',
          value: limitsReached.map(item => `• ${item.label}`).join('\n'),
          inline: false
        });
      }
    }

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    embed.setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  }
};