const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { executeWithSafety } = require('../utils/interaction');
const { SchedulingEnforcementService } = require('../services/scheduling/enforcement');
const { WindowTrackingService } = require('../services/scheduling/window-tracking');
const AutoStrikeManager = require('../services/auto-strike-manager');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('game')
    .setDescription('Game scheduling and management commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('claim-24hr')
        .setDescription('Verify 24-hour contact rule compliance (must be used in game thread)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User to check contact for')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('week')
            .setDescription('Week number to check')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('set-window')
        .setDescription('Set sim window override (Commissioner only)')
        .addStringOption(option =>
          option
            .setName('window-type')
            .setDescription('Type of sim window')
            .setRequired(true)
            .addChoices(
              { name: 'Regular Season', value: 'regular' },
              { name: 'Playoffs', value: 'playoffs' },
              { name: 'Championship', value: 'championship' }
            )
        )
        .addStringOption(option =>
          option
            .setName('week')
            .setDescription('Week number (e.g., "1", "WC", "DIV", "CONF", "SB")')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('start-time')
            .setDescription('Start time in format: YYYY-MM-DD HH:MM (24-hour format)')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('end-time')
            .setDescription('End time in format: YYYY-MM-DD HH:MM (24-hour format)')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('check-status')
        .setDescription('Check the scheduling status of a game thread')
        .addChannelOption(option =>
          option
            .setName('thread')
            .setDescription('Game thread to check (optional - uses current thread if not specified)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('concede')
        .setDescription('Request permission to concede a game')
        .addStringOption(option =>
          option
            .setName('reason')
            .setDescription('Reason for conceding the game')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('week')
            .setDescription('Week number')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('approve-concede')
        .setDescription('Approve a concede request (Commissioner only)')
        .addUserOption(option =>
          option
            .setName('user')
            .setDescription('User requesting to concede')
            .setRequired(true)
        )
        .addStringOption(option =>
          option
            .setName('game-id')
            .setDescription('Game identifier or thread ID')
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    
    const requirements = {
      requireGuild: true,
      requireMember: true
    };

    await executeWithSafety(interaction, async (interaction) => {
      if (subcommand === 'claim-24hr') {
        await this.handleClaimCheck(interaction);
      } else if (subcommand === 'set-window') {
        await this.handleSetWindow(interaction);
      } else if (subcommand === 'check-status') {
        await this.handleCheckStatus(interaction);
      } else if (subcommand === 'concede') {
        await this.handleConcedeRequest(interaction);
      } else if (subcommand === 'approve-concede') {
        await this.handleApproveConcede(interaction);
      }
    }, { requirements, ephemeral: true });
  },

  async handleClaimCheck(interaction) {
    try {
      const targetUser = interaction.options.getUser('user');
      const week = interaction.options.getString('week');
      const channel = interaction.channel;
      const schedulingService = new SchedulingEnforcementService();

      // Verify this is a game thread (must have "vs" or "game" in the name)
      if (!channel.isThread() || 
          !(channel.name.toLowerCase().includes('vs') || 
            channel.name.toLowerCase().includes('game') ||
            channel.name.toLowerCase().includes('neon'))) {
        await interaction.editReply({
          content: '❌ This command must be used inside a game thread (thread name should contain "vs", "game", or "neon").',
          ephemeral: true
        });
        return;
      }

      // Extract team information from thread name if possible
      const threadName = channel.name;
      const teams = this.extractTeamsFromThreadName(threadName);

      // Verify contact using thread messages
      const contactCheck = await schedulingService.verifyContactCompliance(
        targetUser.id,
        channel.id,
        week
      );

      // Create response embed
      const embed = new EmbedBuilder()
        .setTitle('🕐 24-Hour Contact Rule Verification')
        .setDescription(`Checking contact compliance for ${targetUser.tag}`)
        .setColor(contactCheck.compliant ? '#00ff00' : '#ff0000')
        .setTimestamp();

      if (teams.length === 2) {
        embed.addFields({
          name: '🏈 Game',
          value: `${teams[0]} vs ${teams[1]}`,
          inline: false
        });
      }

      if (week) {
        embed.addFields({
          name: '📅 Week',
          value: week,
          inline: true
        });
      }

      embed.addFields(
        {
          name: '👤 User',
          value: `<@${targetUser.id}>`,
          inline: true
        },
        {
          name: '✅ Status',
          value: contactCheck.compliant ? 'COMPLIANT' : 'NON-COMPLIANT',
          inline: true
        }
      );

      // Add contact details
      if (contactCheck.lastContact) {
        embed.addFields({
          name: '🕒 Last Contact',
          value: `<t:${Math.floor(contactCheck.lastContact.timestamp / 1000)}:R>`,
          inline: true
        });

        if (contactCheck.lastContact.messageUrl) {
          embed.addFields({
            name: '💬 Message',
            value: `[View Message](${contactCheck.lastContact.messageUrl})`,
            inline: true
          });
        }
      }

      // Add sim window info if available
      if (contactCheck.simWindow) {
        embed.addFields({
          name: '⏰ Sim Window',
          value: `<t:${Math.floor(contactCheck.simWindow.startTime / 1000)}:f> - <t:${Math.floor(contactCheck.simWindow.endTime / 1000)}:f>`,
          inline: false
        });
      }

      // Add time remaining info
      if (contactCheck.timeRemaining > 0) {
        embed.addFields({
          name: '⏳ Time Remaining',
          value: `${Math.floor(contactCheck.timeRemaining / (1000 * 60 * 60))} hours`,
          inline: true
        });
      }

      // Add audit log entry
      await schedulingService.logContactCheck({
        userId: targetUser.id,
        checkedBy: interaction.user.id,
        threadId: channel.id,
        threadName: threadName,
        week: week,
        result: contactCheck,
        timestamp: new Date().toISOString()
      });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) - 24-Hour Contact Verification' });
      }

      await interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error('Error in 24-hour contact check:', error);
      await interaction.editReply({
        content: '❌ An error occurred while checking contact compliance. Please try again.',
        ephemeral: true
      });
    }
  },

  async handleSetWindow(interaction) {
    try {
      const windowService = new WindowTrackingService();
      const schedulingService = new SchedulingEnforcementService();
      
      // Check if user has commissioner permissions
      const hasPermission = interaction.member.roles.cache.has(config.getCommissionerRoleId()) ||
                           interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        await interaction.editReply({
          content: '❌ Only commissioners can set sim window overrides.',
          ephemeral: true
        });
        return;
      }

      const windowType = interaction.options.getString('window-type');
      const week = interaction.options.getString('week');
      const startTimeStr = interaction.options.getString('start-time');
      const endTimeStr = interaction.options.getString('end-time');

      // Parse and validate timestamps
      const startTime = new Date(startTimeStr);
      const endTime = new Date(endTimeStr);

      if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
        await interaction.editReply({
          content: '❌ Invalid date format. Use YYYY-MM-DD HH:MM format (e.g., 2024-01-15 14:30)',
          ephemeral: true
        });
        return;
      }

      if (startTime >= endTime) {
        await interaction.editReply({
          content: '❌ End time must be after start time.',
          ephemeral: true
        });
        return;
      }

      if (startTime <= new Date()) {
        await interaction.editReply({
          content: '❌ Start time must be in the future.',
          ephemeral: true
        });
        return;
      }

      // Set the window override
      const result = await windowService.setWindowOverride({
        windowType,
        week,
        startTime: startTime.getTime(),
        endTime: endTime.getTime(),
        setBy: interaction.user.id,
        reason: `Commissioner override by ${interaction.user.tag}`
      });

      const embed = new EmbedBuilder()
        .setTitle('⏰ Sim Window Override Set')
        .setDescription(`Successfully configured sim window for ${windowType} Week ${week}`)
        .setColor('#00ff00')
        .addFields(
          {
            name: '📅 Week',
            value: week,
            inline: true
          },
          {
            name: '🎮 Window Type',
            value: windowType.charAt(0).toUpperCase() + windowType.slice(1),
            inline: true
          },
          {
            name: '👤 Set By',
            value: `<@${interaction.user.id}>`,
            inline: true
          },
          {
            name: '⏰ Start Time',
            value: `<t:${Math.floor(startTime.getTime() / 1000)}:F>`,
            inline: false
          },
          {
            name: '🏁 End Time',
            value: `<t:${Math.floor(endTime.getTime() / 1000)}:F>`,
            inline: false
          },
          {
            name: '⏳ Duration',
            value: `${Math.round((endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60))} hours`,
            inline: true
          }
        )
        .setTimestamp();

      // Add audit log
      await schedulingService.logWindowOverride({
        windowType,
        week,
        startTime: startTime.getTime(),
        endTime: endTime.getTime(),
        setBy: interaction.user.id,
        guildId: interaction.guild.id,
        channelId: interaction.channel.id,
        timestamp: new Date().toISOString()
      });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) - Sim Window Override' });
      }

      await interaction.editReply({
        embeds: [embed]
      });

    } catch (error) {
      console.error('Error setting sim window:', error);
      await interaction.editReply({
        content: '❌ An error occurred while setting the sim window override. Please try again.',
        ephemeral: true
      });
    }
  },

  async handleCheckStatus(interaction) {
    try {
      const schedulingService = new SchedulingEnforcementService();
      let targetThread = interaction.options.getChannel('thread');
      
      // If no thread specified, use current channel
      if (!targetThread) {
        targetThread = interaction.channel;
      }

      // Validate it's a thread
      if (!targetThread.isThread()) {
        await interaction.editReply({
          content: '❌ The target channel is not a thread. Please specify a game thread or use this command in a thread.',
          ephemeral: true
        });
        return;
      }

      // Get thread analysis
      const threadStatus = await schedulingService.getThreadStatus(targetThread.id);

      const embed = new EmbedBuilder()
        .setTitle('🔍 Game Thread Status')
        .setColor('#3498db')
        .addFields(
          { name: 'Thread', value: `${targetThread}`, inline: false },
          { name: 'Is Game Thread', value: threadStatus.isGameThread ? '✅ Yes' : '❌ No', inline: true },
          { name: 'Thread Created', value: `<t:${Math.floor(threadStatus.createdAt / 1000)}:f>`, inline: true }
        );

      if (threadStatus.isGameThread && threadStatus.participants.length > 0) {
        embed.addFields({
          name: 'Participants',
          value: threadStatus.participants.map(id => `<@${id}>`).join('\n'),
          inline: false
        });

        // Add contact status for each participant
        for (const participantId of threadStatus.participants) {
          const contactCheck = await schedulingService.verifyContactCompliance(
            participantId,
            targetThread.id
          );
          
          embed.addFields({
            name: `Contact Status: <@${participantId}>`,
            value: contactCheck.compliant ? '✅ Compliant' : '❌ Non-compliant',
            inline: true
          });
        }
      }

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE) - Game Status Check' });
      }

      await interaction.editReply({
        embeds: [embed],
        ephemeral: true
      });

    } catch (error) {
      console.error('Error in /game check-status:', error);
      await interaction.editReply({
        content: '❌ An error occurred while checking the game status.',
        ephemeral: true
      });
    }
  },

  // Helper function to extract team names from thread name
  extractTeamsFromThreadName(threadName) {
    const teams = [];
    
    // Look for "Team1 vs Team2" pattern
    const vsMatch = threadName.match(/(.+?)\s+vs\s+(.+?)(?:\s|$)/i);
    if (vsMatch) {
      teams.push(vsMatch[1].trim(), vsMatch[2].trim());
    }
    
    // Look for "@Team1 @Team2" pattern 
    const atMatches = threadName.match(/@(\w+)/g);
    if (atMatches && atMatches.length >= 2) {
      teams.push(atMatches[0].substring(1), atMatches[1].substring(1));
    }

    return teams;
  },

  async handleConcedeRequest(interaction) {
    try {
      const reason = interaction.options.getString('reason');
      const week = interaction.options.getString('week');
      const channel = interaction.channel;
      
      // Verify this is a game thread
      if (!channel.isThread() || 
          !(channel.name.toLowerCase().includes('vs') || 
            channel.name.toLowerCase().includes('game'))) {
        await interaction.editReply({
          content: '❌ This command must be used inside a game thread.',
          ephemeral: true
        });
        return;
      }

      const gameId = channel.id;
      const userId = interaction.user.id;

      // Check if already has approval
      if (AutoStrikeManager.hasConcedeApproval(userId, gameId)) {
        await interaction.editReply({
          content: '✅ You already have approval to concede this game.',
          ephemeral: true
        });
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle('🏳️ Concede Request')
        .setDescription(`<@${userId}> is requesting permission to concede this game`)
        .setColor('#FF6B35')
        .addFields(
          { name: 'Player', value: `<@${userId}>`, inline: true },
          { name: 'Game Thread', value: `${channel}`, inline: true },
          { name: 'Reason', value: reason, inline: false }
        )
        .setTimestamp();

      if (week) {
        embed.addFields({ name: 'Week', value: week, inline: true });
      }

      embed.addFields({
        name: '⚠️ Commissioner Action Required',
        value: 'Use `/game approve-concede` to approve this request.',
        inline: false
      });

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      // Post request in the thread (not ephemeral)
      await interaction.editReply({
        embeds: [embed]
      });

      // Also notify commissioners in a separate ephemeral response
      await interaction.followUp({
        content: `🔔 Commissioner notification: <@${userId}> has requested to concede in ${channel}`,
        ephemeral: false
      });

    } catch (error) {
      console.error('Error in concede request:', error);
      await interaction.editReply({
        content: '❌ An error occurred while processing the concede request.',
        ephemeral: true
      });
    }
  },

  async handleApproveConcede(interaction) {
    try {
      // Check commissioner permissions
      const hasPermission = interaction.member.roles.cache.has(config.getCommissionerRoleId()) ||
                           interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        await interaction.editReply({
          content: '❌ Only commissioners can approve concede requests.',
          ephemeral: true
        });
        return;
      }

      const targetUser = interaction.options.getUser('user');
      const gameId = interaction.options.getString('game-id');
      
      // Grant approval
      AutoStrikeManager.grantConcedeApproval(targetUser.id, gameId, interaction.user.id);

      const embed = new EmbedBuilder()
        .setTitle('✅ Concede Approved')
        .setColor('#28A745')
        .addFields(
          { name: 'Player', value: `<@${targetUser.id}>`, inline: true },
          { name: 'Game ID', value: gameId, inline: true },
          { name: 'Approved By', value: `<@${interaction.user.id}>`, inline: true }
        )
        .setTimestamp();

      if (config.isTestMode()) {
        embed.setFooter({ text: '(TEST MODE)' });
      }

      await interaction.editReply({
        embeds: [embed]
      });

      // Notify the user
      await interaction.followUp({
        content: `🎯 <@${targetUser.id}> you now have permission to concede your game in thread/channel ID: ${gameId}`,
        ephemeral: false
      });

    } catch (error) {
      console.error('Error approving concede:', error);
      await interaction.editReply({
        content: '❌ An error occurred while approving the concede request.',
        ephemeral: true
      });
    }
  }
};