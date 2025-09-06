const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { executeWithSafety, validateContext } = require('../utils/interaction');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rules')
    .setDescription('League rules and documentation')
    .addSubcommand(subcommand =>
      subcommand
        .setName('post')
        .setDescription('Post or refresh league rules (Commissioner only)')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('View specific rule section')
        .addStringOption(option =>
          option
            .setName('section')
            .setDescription('Rule section to view')
            .setRequired(true)
            .addChoices(
              { name: 'Gameplay Rules', value: 'gameplay' },
              { name: 'Trading Rules', value: 'trades' },
              { name: 'Dev Store Rules', value: 'devstore' },
              { name: 'Streaming Requirements', value: 'streaming' },
              { name: 'Position Changes', value: 'positions' },
              { name: 'Sim Rules', value: 'sim' }
            )
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    const commissionerRoleId = config.getCommissionerRoleId();
    
    // Set requirements based on subcommand
    const requirements = {
      requireGuild: true,
      requireMember: subcommand === 'post',
      requireRole: subcommand === 'post' ? commissionerRoleId : null,
      roleErrorMessage: '❌ Only commissioners can post rules.'
    };

    await executeWithSafety(interaction, async (interaction) => {
      if (subcommand === 'post') {
        await this.handlePost(interaction);
      } else if (subcommand === 'view') {
        await this.handleView(interaction);
      }
    }, { 
      requirements, 
      ephemeral: subcommand !== 'post'
    });
  },

  async handlePost(interaction) {
    const rulesChannelId = config.getChannel('LG_RULES_CHANNEL_ID');
    
    if (!rulesChannelId) {
      await interaction.editReply({
        content: '❌ Rules channel not configured. Please set LG_RULES_CHANNEL_ID.',
        ephemeral: true
      });
      return;
    }

    const channel = interaction.guild.channels.cache.get(rulesChannelId);
    if (!channel) {
      await interaction.editReply({
        content: '❌ Rules channel not found.',
        ephemeral: true
      });
      return;
    }

    // Create comprehensive rules embeds
    const embeds = this.createRulesEmbeds();

    try {
      // Clear existing messages and post new rules
      await channel.bulkDelete(10);
      
      for (const embed of embeds) {
        await channel.send({ embeds: [embed] });
      }

      await interaction.editReply({
        content: `✅ League rules posted successfully in <#${rulesChannelId}>`,
        ephemeral: true
      });

    } catch (error) {
      console.error('Error posting rules:', error);
      await interaction.editReply({
        content: '❌ Failed to post rules. Check bot permissions.',
        ephemeral: true
      });
    }
  },

  async handleView(interaction) {
    const section = interaction.options.getString('section');
    const embed = this.createRuleSection(section);

    await interaction.editReply({ embeds: [embed] });
  },

  createRulesEmbeds() {
    const embeds = [];

    // Main rules embed
    const mainEmbed = new EmbedBuilder()
      .setTitle('📜 Madden Franchise League Rules')
      .setDescription('**Welcome to the league! Please read all rules carefully.**')
      .setColor(0x0066cc)
      .addFields({
        name: '📋 Rule Sections',
        value: '• **Gameplay Rules** - Game settings and conduct\n• **Trading Rules** - Player and pick trading\n• **Dev Store Rules** - Upgrade purchases and limits\n• **Streaming Requirements** - Recording and streaming\n• **Position Changes** - Player position rules\n• **Sim Rules** - Advance and scheduling',
        inline: false
      })
      .setTimestamp();

    if (config.isTestMode()) {
      mainEmbed.setFooter({ text: '(TEST MODE)' });
    }

    embeds.push(mainEmbed);

    // Individual rule sections
    const sections = ['gameplay', 'trades', 'devstore', 'streaming', 'positions', 'sim'];
    sections.forEach(section => {
      embeds.push(this.createRuleSection(section));
    });

    return embeds;
  },

  createRuleSection(section) {
    const embeds = {
      gameplay: new EmbedBuilder()
        .setTitle('🎮 Gameplay Rules')
        .setColor(0x00ff00)
        .addFields(
          {
            name: 'Game Settings',
            value: '• All-Madden difficulty\n• 15-minute quarters\n• Accelerated clock: ON\n• Injuries: ON (60 seconds)\n• Weather: ON',
            inline: false
          },
          {
            name: 'Conduct',
            value: '• No rage quitting\n• No excessive celebration\n• Respect your opponent\n• Play realistically (no cheese plays)',
            inline: false
          },
          {
            name: 'Violations',
            value: 'Breaking gameplay rules results in:\n• 1st offense: Warning\n• 2nd offense: Strike\n• 3rd offense: Suspension',
            inline: false
          }
        ),

      trades: new EmbedBuilder()
        .setTitle('🔄 Trading Rules')
        .setColor(0xff6600)
        .addFields(
          {
            name: 'Trade Deadline',
            value: '• Week 10 of regular season\n• No trades during playoffs\n• Must be submitted via `/trade submit`',
            inline: false
          },
          {
            name: 'Trade Requirements',
            value: '• Both parties must agree\n• Commissioner approval required\n• Fair value exchange\n• No salary dumping',
            inline: false
          },
          {
            name: 'Prohibited Trades',
            value: '• Trading to help friends\n• Unrealistic trades\n• Trades involving real money\n• Future season promises',
            inline: false
          }
        ),

      devstore: new EmbedBuilder()
        .setTitle('🏪 Dev Store Rules')
        .setColor(0x9900cc)
        .addFields(
          {
            name: 'Purchase Rules',
            value: '• Tier-based limits apply\n• One QB 90 XF per team per season\n• Max 2 speed boosts per team\n• Must specify target player',
            inline: false
          },
          {
            name: 'Restrictions',
            value: '• No duplicate upgrades on same player\n• Cannot exceed tier allowances\n• All purchases must be paid for\n• Upgrades apply immediately',
            inline: false
          },
          {
            name: 'Buy All Package',
            value: '• 25% discount on all tier items\n• Automatically applies best upgrades\n• One-time purchase per season\n• Subject to same limits',
            inline: false
          }
        ),

      streaming: new EmbedBuilder()
        .setTitle('📹 Streaming Requirements')
        .setColor(0xcc0099)
        .addFields(
          {
            name: 'Required Games',
            value: '• All playoff games must be streamed\n• Divisional rival games\n• Games involving disputes\n• Commissioner-requested games',
            inline: false
          },
          {
            name: 'Recording',
            value: '• Minimum 720p quality\n• Save for 48 hours minimum\n• Must include game audio\n• Full game recording required',
            inline: false
          },
          {
            name: 'Platforms',
            value: '• Twitch (preferred)\n• YouTube Live\n• Discord Go Live (emergency)\n• Must share link before kickoff',
            inline: false
          }
        ),

      positions: new EmbedBuilder()
        .setTitle('👥 Position Changes')
        .setColor(0x00cccc)
        .addFields(
          {
            name: 'Allowed Changes',
            value: '• Within same position group only\n• Must be realistic for player\n• Cannot create unfair advantages\n• Subject to commissioner review',
            inline: false
          },
          {
            name: 'Position Groups',
            value: '• QB: QB only\n• RB/FB: RB, FB\n• WR/TE: WR, TE\n• OL: C, LG, RG, LT, RT\n• DL: DE, DT, NT\n• LB: LOLB, MLB, ROLB\n• DB: CB, FS, SS',
            inline: false
          },
          {
            name: 'Restrictions',
            value: '• No cross-group changes\n• Max 3 changes per season\n• Cannot change after Week 8\n• Must notify commissioners',
            inline: false
          }
        ),

      sim: new EmbedBuilder()
        .setTitle('⏰ Sim Rules')
        .setColor(0xcccc00)
        .addFields(
          {
            name: 'Advance Schedule',
            value: '• Regular season: Every 48 hours\n• Playoffs: Every 72 hours\n• Times posted in league chat\n• Extensions may be granted',
            inline: false
          },
          {
            name: 'Game Scheduling',
            value: '• Must schedule within 24 hours of advance\n• Use league chat or DMs\n• Communicate availability clearly\n• Reschedule if necessary',
            inline: false
          },
          {
            name: 'Missed Games',
            value: '• User games will be simulated\n• Both teams no-show = sim\n• Repeated no-shows = strikes\n• Valid excuses accepted',
            inline: false
          }
        )
    };

    const embed = embeds[section] || new EmbedBuilder()
      .setTitle('❌ Section Not Found')
      .setDescription('The requested rule section does not exist.')
      .setColor(0xff0000);

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE)' });
    }

    return embed.setTimestamp();
  }
};