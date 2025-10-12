/**
 * GOTW (Game of the Week) Controller
 *
 * Complete poll management system:
 * - Creates polls with vote buttons
 * - Auto-locks at kickoff time
 * - Calculates results and determines winner
 * - Awards NP to winning team owner and correct voters
 * - Integrates with fanout system for #lg-chat updates
 *
 * @module features/gotw/gotwController
 */

const { EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require('discord.js');
const db = require('../../services/sqlite-storage');
const gotwConfig = require('../../config/gotw');
const teamService = require('../../services/teams');
const { fanoutMirror } = require('../announce/fanout');
const { rows, linkButton, threadButton } = require('../common/buttons');
const { postGOTWEmbedAndPoll } = require('./gotwAutoPost');

/**
 * Create a GOTW poll with vote buttons
 *
 * @param {Object} options - Poll creation options
 * @param {import('discord.js').Client} options.client - Discord client
 * @param {number} options.season - Season year
 * @param {number} options.week - Week number
 * @param {string} options.homeTeam - Home team name
 * @param {string} options.awayTeam - Away team name
 * @param {string} options.kickoffAt - Kickoff ISO timestamp
 * @param {string} [options.source='local'] - Data source ('neon' or 'local')
 * @param {string} [options.neonGameId=null] - Neon game ID for hybrid sync
 * @returns {Promise<Object>} Poll creation result { gotwId, pollMessageId, mirrorMessageId }
 */
async function createPoll(options) {
  const {
    client,
    season,
    week,
    homeTeam,
    awayTeam,
    kickoffAt,
    source = 'local',
    neonGameId = null
  } = options;

  // Feature flag check
  if (!gotwConfig.enabled) {
    console.log('[GOTW] Feature disabled, skipping poll creation');
    return { success: false, reason: 'feature_disabled' };
  }

  if (!gotwConfig.channelId) {
    console.error('[GOTW] channelId not configured');
    return { success: false, reason: 'channel_not_configured' };
  }

  try {
    // Save GOTW game to database
    console.log(`[GOTW] Creating game: ${season} Week ${week} - ${homeTeam} @ ${awayTeam}`);
    const result = db.saveGotwGame({
      season,
      week,
      homeTeam,
      awayTeam,
      kickoffAt,
      source,
      neonGameId
    });

    const gotwId = result.lastInsertRowid;
    console.log(`[GOTW] Game saved with ID: ${gotwId}`);

    // Fetch full GOTW record and post using standardized AutoPost (ensures consistent visuals + scheduling)
    const gotw = db.getGotwGameById(gotwId);
    if (!gotw) {
      throw new Error('Failed to fetch GOTW after insert');
    }

    const pollMessageId = await postGOTWEmbedAndPoll({ gotw, client });
    if (!pollMessageId) {
      throw new Error('Failed to post GOTW poll message');
    }

    // Attempt league-wide announcement (optional)
    try {
      const announceCfg = (() => { try { return require('../../config/announce'); } catch { return {}; } })();
      const generalChannelId = process.env.LEAGUE_GENERAL_CHANNEL_ID
        || gotwConfig.lgChatChannelId
        || announceCfg.lgChatChannelId
        || '';

      if (generalChannelId) {
        const gotwChannel = await client.channels.fetch(gotwConfig.channelId).catch(() => null);
        const generalChannel = await client.channels.fetch(generalChannelId).catch(() => null);
        if (gotwChannel?.isTextBased() && generalChannel?.isTextBased()) {
          const kickoffDate = new Date(gotw.kickoff_at);
          const kickoffTs = Math.floor(kickoffDate.getTime() / 1000);
          const jumpUrl = `https://discord.com/channels/${gotwChannel.guildId}/${gotwChannel.id}/${pollMessageId}`;

          const embed = new EmbedBuilder()
            .setTitle('🏈 Game of the Week Poll is LIVE!')
            .setDescription(
              `Week ${gotw.week}: **${gotw.away_team} @ ${gotw.home_team}**\n` +
              `Kickoff: <t:${kickoffTs}:F>\n\n` +
              `Vote now in <#${gotwChannel.id}> to earn **+1 NP** if you pick correctly!\n` +
              `⏰ Only votes submitted BEFORE kickoff count for rewards.`
            )
            .setColor(0x5865F2)
            .setTimestamp();

          const jumpButton = linkButton('Jump to Poll →', jumpUrl);

          await generalChannel.send({
            content: '@everyone',
            embeds: [embed],
            components: rows(jumpButton),
          });

          console.log('[GOTW] Announcement posted to general channel');
        }
      } else {
        console.log('[GOTW] League general channel not configured; skipping announcement');
      }
    } catch (annErr) {
      console.warn('[GOTW] Failed to post general announcement:', annErr.message);
    }

    // Log audit
    db.auditLog(
      'GOTW_POLL_CREATED',
      null,
      `Created GOTW poll for ${homeTeam} vs ${awayTeam} (Season ${season}, Week ${week})`
    );

    return {
      success: true,
      gotwId,
      pollMessageId,
      mirrorMessageId: null // fanout handled inside AutoPost
    };

  } catch (error) {
    console.error('[GOTW] Error creating poll:', error);
    db.auditLog('GOTW_POLL_ERROR', null, `Failed to create poll: ${error.message}`);
    return { success: false, error: error.message };
  }
}

/**
 * Update kickoff time for an existing GOTW and refresh the poll embed
 * - Updates DB kickoff
 * - Cancels existing lock job and reschedules
 * - Edits the poll embed to show new kickoff
 * @param {Object} options
 * @param {import('discord.js').Client} options.client
 * @param {number} options.gotwId
 * @param {string} options.kickoffAt - ISO timestamp
 */
async function updateKickoff(options) {
  const { client, gotwId, kickoffAt } = options;

  if (!gotwConfig.enabled) {
    return { success: false, reason: 'feature_disabled' };
  }

  try {
    const game = db.getGotwGameById(gotwId);
    if (!game) {
      return { success: false, reason: 'game_not_found' };
    }
    if (game.closed) {
      return { success: false, reason: 'already_closed' };
    }

    // Update DB kickoff
    db.updateGotwKickoff(gotwId, kickoffAt);

    // Reload record to get latest values
    const updated = db.getGotwGameById(gotwId);

    // Cancel and reschedule lock job
    const { cancelLockJob, scheduleGOTWLockJob } = require('./gotwScheduler');
    cancelLockJob(gotwId);
    scheduleGOTWLockJob({
      gotwId,
      kickoffAt: updated.kickoff_at,
      lockEarlyMin: gotwConfig.lockEarlyMin,
      client,
    });

    // Edit existing poll embed to reflect new kickoff
    if (updated.poll_message_id) {
      const channel = await client.channels.fetch(gotwConfig.channelId).catch(() => null);
      if (channel?.isTextBased()) {
        const msg = await channel.messages.fetch(updated.poll_message_id).catch(() => null);
        if (msg && msg.embeds && msg.embeds.length > 0) {
          const { buildGotwEmbed } = require('./gotwAutoPost');
          const refreshedEmbed = buildGotwEmbed(updated);
          await msg.edit({ embeds: [refreshedEmbed], components: msg.components });
        }
      }
    }

    db.auditLog('GOTW_KICKOFF_UPDATED', null, `Updated kickoff for GOTW ${gotwId} to ${kickoffAt}`);

    return { success: true, kickoffAt: updated.kickoff_at };
  } catch (error) {
    console.error('[GOTW] Error updating kickoff:', error);
    return { success: false, error: error.message };
  }
}


/**
 * Lock a GOTW poll (disable buttons, update message)
 * Called automatically at kickoff time
 *
 * @param {Object} options - Lock options
 * @param {import('discord.js').Client} options.client - Discord client
 * @param {number} options.gotwId - GOTW game ID
 * @param {string} [options.reason='kickoff'] - Lock reason
 * @returns {Promise<Object>} Lock result { success, voteCounts }
 */
async function lockPoll(options) {
  const { client, gotwId, reason = 'kickoff' } = options;

  if (!gotwConfig.enabled) {
    return { success: false, reason: 'feature_disabled' };
  }

  try {
    // Get GOTW game
    const game = db.getGotwGameById(gotwId);
    if (!game) {
      console.error(`[GOTW] Game not found: ${gotwId}`);
      return { success: false, reason: 'game_not_found' };
    }

    if (game.closed) {
      console.log(`[GOTW] Poll already closed: ${gotwId}`);
      return { success: false, reason: 'already_closed' };
    }

    console.log(`[GOTW] Locking poll ${gotwId} - Reason: ${reason}`);

    // Get vote counts
    const voteCounts = db.getGotwVoteCounts(gotwId);
    const homeVotes = voteCounts.find(v => v.pick_team === 'home')?.count || 0;
    const awayVotes = voteCounts.find(v => v.pick_team === 'away')?.count || 0;
    const totalVotes = homeVotes + awayVotes;

    console.log(`[GOTW] Vote counts - Home: ${homeVotes}, Away: ${awayVotes}, Total: ${totalVotes}`);

    // Fetch and update poll message
    if (game.poll_message_id) {
      const channel = await client.channels.fetch(gotwConfig.channelId).catch(() => null);
      if (channel?.isTextBased()) {
        const pollMessage = await channel.messages.fetch(game.poll_message_id).catch(err => {
          console.warn(`[GOTW] Failed to fetch poll message: ${err.message}`);
          return null;
        });

        if (pollMessage) {
          // Build updated embed
          const kickoffDate = new Date(game.kickoff_at);
          const kickoffTimestamp = Math.floor(kickoffDate.getTime() / 1000);

          const embed = new EmbedBuilder()
            .setTitle('🏆 GAME OF THE WEEK')
            .setDescription(
              `**${game.home_team}** vs **${game.away_team}**\n\n` +
              `**Kickoff:** <t:${kickoffTimestamp}:F>\n\n` +
              `🔒 **Poll Closed** (${reason})\n\n` +
              `**Votes:**\n` +
              `🏠 ${game.home_team}: **${homeVotes}** votes\n` +
              `✈️ ${game.away_team}: **${awayVotes}** votes\n` +
              `📊 Total: **${totalVotes}** votes\n\n` +
              `Results will be calculated after the game.`
            )
            .setColor(0xFF6600)
            .setFooter({ text: `Season ${game.season} • Week ${game.week}` })
            .setTimestamp();

          // Disable buttons
          const disabledHomeButton = ButtonBuilder.from(pollMessage.components[0].components[0])
            .setDisabled(true);
          const disabledAwayButton = ButtonBuilder.from(pollMessage.components[0].components[1])
            .setDisabled(true);

          const disabledRow = new ActionRowBuilder().addComponents(disabledHomeButton, disabledAwayButton);

          await pollMessage.edit({
            embeds: [embed],
            components: [disabledRow]
          });

          console.log(`[GOTW] Poll message updated: ${game.poll_message_id}`);

          // Update fanout mirror
          try {
            const summary = `🔒 GOTW Poll Closed: **${game.home_team}** vs **${game.away_team}** • ${totalVotes} votes`;
            const jumpUrl = `https://discord.com/channels/${channel.guildId}/${channel.id}/${pollMessage.id}`;
            const jumpButton = threadButton('View Results', jumpUrl);

            await fanoutMirror({
              type: 'gotw_live',
              client,
              sourceMessageId: pollMessage.id,
              summary,
              components: rows(jumpButton),
              ping: false
            });

            console.log('[GOTW] Mirror updated in #lg-chat');
          } catch (err) {
            console.warn('[GOTW] Failed to update mirror:', err.message);
          }
        }
      }
    }

    // Log audit
    db.auditLog('GOTW_POLL_LOCKED', null, `Locked GOTW poll ${gotwId} (Reason: ${reason}, Votes: ${totalVotes})`);

    return {
      success: true,
      voteCounts: { home: homeVotes, away: awayVotes, total: totalVotes }
    };

  } catch (error) {
    console.error('[GOTW] Error locking poll:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Tally results and determine winner
 * Should be called after the game is completed
 *
 * @param {Object} options - Tally options
 * @param {import('discord.js').Client} options.client - Discord client
 * @param {number} options.gotwId - GOTW game ID
 * @param {string} options.winnerTeam - Winning team name ('home' or 'away' or team name)
 * @returns {Promise<Object>} Tally result { success, winner, homeVotes, awayVotes }
 */
async function tallyResults(options) {
  const { client, gotwId, winnerTeam } = options;

  if (!gotwConfig.enabled) {
    return { success: false, reason: 'feature_disabled' };
  }

  try {
    // Get GOTW game
    const game = db.getGotwGameById(gotwId);
    if (!game) {
      console.error(`[GOTW] Game not found: ${gotwId}`);
      return { success: false, reason: 'game_not_found' };
    }

    console.log(`[GOTW] Tallying results for game ${gotwId} - Winner: ${winnerTeam}`);

    // Normalize winner to 'home' or 'away'
    let normalizedWinner;
    if (winnerTeam === 'home' || winnerTeam === game.home_team) {
      normalizedWinner = 'home';
    } else if (winnerTeam === 'away' || winnerTeam === game.away_team) {
      normalizedWinner = 'away';
    } else if (winnerTeam === 'tie') {
      normalizedWinner = 'tie';
    } else {
      console.error(`[GOTW] Invalid winner: ${winnerTeam}`);
      return { success: false, reason: 'invalid_winner' };
    }

    // Get vote counts (only votes submitted at or before kickoff)
    const voteCounts = db.getGotwVoteCountsBefore(gotwId, game.kickoff_at);
    const homeVotes = voteCounts.find(v => v.pick_team === 'home')?.count || 0;
    const awayVotes = voteCounts.find(v => v.pick_team === 'away')?.count || 0;


    const correctVotesTotal = normalizedWinner === 'tie'
      ? (homeVotes + awayVotes)
      : (normalizedWinner === 'home' ? homeVotes : awayVotes);

    console.log(`[GOTW] Final vote counts (pre-kickoff only) - Home: ${homeVotes}, Away: ${awayVotes}`);

    // Close poll in database
    db.closeGotwPoll(gotwId, normalizedWinner);

    // Prepare final results embed (to be posted in scores/updates channel)
    const kickoffDate = new Date(game.kickoff_at);
    const kickoffTimestamp = Math.floor(kickoffDate.getTime() / 1000);
    const winnerDisplay = normalizedWinner === 'tie'
      ? '🤝 **TIE GAME**'
      : normalizedWinner === 'home'
        ? `🏆 **${game.home_team} WINS!**`
        : `🏆 **${game.away_team} WINS!**`;

    const finalEmbed = new EmbedBuilder()
      .setTitle('🏆 GAME OF THE WEEK - FINAL')
      .setDescription(
        `**${game.home_team}** vs **${game.away_team}**\n\n` +
        `**Kickoff:** <t:${kickoffTimestamp}:F>\n\n` +
        `${winnerDisplay}\n\n` +
        `**Final Votes:**\n` +
        `🏠 ${game.home_team}: **${homeVotes}** votes ${normalizedWinner === 'home' ? '✅' : ''}\n` +
        `✈️ ${game.away_team}: **${awayVotes}** votes ${normalizedWinner === 'away' ? '✅' : ''}\n\n` +
        `**NP Rewards:**\n` +
        `• Winning team owner: **+${gotwConfig.winnerReward} NP**\n` +
        `• Correct voters (${correctVotesTotal}): **+${gotwConfig.voterReward} NP** each\n\n` +
        `Rewards will be distributed shortly.`
      )
      .setColor(0xFFD700)
      .setFooter({ text: `Season ${game.season} • Week ${game.week}` })
      .setTimestamp();

    // Post final embed to scores/updates channel (keep GOTW channel clean)
    const finalsChannelId = process.env.GOTW_FINALS_CHANNEL_ID || '1273001557994111016';
    let finalsMessage = null;
    try {
      const finalsChannel = await client.channels.fetch(finalsChannelId).catch(() => null);
      if (finalsChannel?.isTextBased()) {
        finalsMessage = await finalsChannel.send({ embeds: [finalEmbed] });
        console.log(`[GOTW] Final results posted to finals channel: ${finalsChannelId} (msg ${finalsMessage.id})`);
      } else {
        console.warn('[GOTW] Finals channel not found or not text-based:', finalsChannelId);
      }
    } catch (err) {
      console.warn('[GOTW] Failed to post final results to finals channel:', err.message);
    }

    // Clean up poll message in GOTW channel: disable/remove buttons and mark as closed
    if (game.poll_message_id) {
      const channel = await client.channels.fetch(gotwConfig.channelId).catch(() => null);
      if (channel?.isTextBased()) {
        const pollMessage = await channel.messages.fetch(game.poll_message_id).catch(() => null);
        if (pollMessage) {
          const closedEmbed = new EmbedBuilder()
            .setTitle('🏆 GAME OF THE WEEK')
            .setDescription(`**${game.home_team}** vs **${game.away_team}**\n\n🔒 Poll closed. Final results posted in <#${finalsChannelId}>`)
            .setColor(0xFF6600)
            .setFooter({ text: `Season ${game.season} • Week ${game.week}` })
            .setTimestamp();

          await pollMessage.edit({ embeds: [closedEmbed], components: [] });
          console.log(`[GOTW] Poll message cleaned (buttons removed): ${game.poll_message_id}`);
        }
      }
    }

    // Update fanout mirror to point to the finals message if available
    try {
      const winnerName = normalizedWinner === 'tie' ? 'TIE' : (normalizedWinner === 'home' ? game.home_team : game.away_team);
      const summary = `🏆 GOTW Final: **${winnerName}** wins! ${correctVotesTotal} correct voters earn +${gotwConfig.voterReward} NP`;
      const jumpUrl = finalsMessage ? `https://discord.com/channels/${finalsMessage.guildId}/${finalsMessage.channelId}/${finalsMessage.id}` : null;
      const components = jumpUrl ? rows(threadButton('View Final Results', jumpUrl)) : undefined;

      await fanoutMirror({
        type: 'gotw_final',
        client,
        sourceMessageId: finalsMessage?.id || game.poll_message_id,
        summary,
        components: components,
        ping: true
      });

      console.log('[GOTW] Mirror updated with final results');
    } catch (err) {
      console.warn('[GOTW] Failed to update mirror:', err.message);
    }

    // Log audit
    db.auditLog('GOTW_RESULTS_TALLIED', null, `Tallied GOTW results for game ${gotwId} - Winner: ${normalizedWinner} (${correctVotesTotal} correct votes)`);

    return {
      success: true,
      winner: normalizedWinner,
      homeVotes,
      awayVotes,
      correctVotes: correctVotesTotal
    };

  } catch (error) {
    console.error('[GOTW] Error tallying results:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Award NP to winning team owner and correct voters
 * Should be called after tallyResults
 *
 * @param {Object} options - Award options
 * @param {number} options.gotwId - GOTW game ID
 * @param {number} [options.simCutoffWeeks=2] - Weeks until NP expires (based on SIM_CUTOFF_CRON)
 * @returns {Promise<Object>} Award result { success, ownerRewards, voterRewards }
 */
async function awardNP(options) {
  const { gotwId, simCutoffWeeks = 2 } = options;

  if (!gotwConfig.enabled) {
    return { success: false, reason: 'feature_disabled' };
  }

  try {
    // Get GOTW game
    const game = db.getGotwGameById(gotwId);
    if (!game) {
      console.error(`[GOTW] Game not found: ${gotwId}`);
      return { success: false, reason: 'game_not_found' };
    }

    if (!game.closed || !game.winner_team) {
      console.error(`[GOTW] Game not closed or no winner: ${gotwId}`);
      return { success: false, reason: 'game_not_closed' };
    }

    console.log(`[GOTW] Awarding NP for game ${gotwId} - Winner: ${game.winner_team}`);

    // Calculate NP expiration (simCutoffWeeks from now)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (simCutoffWeeks * 7));
    const expiresAtISO = expiresAt.toISOString();

    const ownerRewards = [];
    const voterRewards = [];

    // Award winning team owner(s)
    const winningTeamName = game.winner_team === 'home' ? game.home_team : game.away_team;

    // If tie, award both team owners
    const teamsToReward = game.winner_team === 'tie' ? [game.home_team, game.away_team] : [winningTeamName];

    // Get all team ownership data
    const teamOwnership = teamService.getTeamOwnership();

    for (const teamName of teamsToReward) {
      // Find team owner from team service
      const teamData = teamOwnership[teamName];

      if (teamData && teamData.ownerId) {
        db.addNP(teamData.ownerId, 'GOTW_WIN', gotwConfig.winnerReward, expiresAtISO);
        ownerRewards.push({
          userId: teamData.ownerId,
          team: teamName,
          amount: gotwConfig.winnerReward
        });
        console.log(`[GOTW] Awarded +${gotwConfig.winnerReward} NP to owner of ${teamName} (${teamData.ownerId})`);
      } else {
        console.warn(`[GOTW] Team ${teamName} has no owner, skipping reward`);
      }
    }

    // Award correct voters (only those who voted at or before kickoff)
    const votes = db.getGotwVotesBefore(gotwId, game.kickoff_at);
    const correctPick = game.winner_team; // 'home', 'away', or 'tie'

    for (const vote of votes) {
      // If tie, everyone is correct
      const isCorrect = correctPick === 'tie' || vote.pick_team === correctPick;

      if (isCorrect) {
        db.addNP(vote.user_id, 'GOTW_VOTE', gotwConfig.voterReward, expiresAtISO);
        voterRewards.push({
          userId: vote.user_id,
          pick: vote.pick_team,
          amount: gotwConfig.voterReward
        });
        console.log(`[GOTW] Awarded +${gotwConfig.voterReward} NP to voter ${vote.user_id} (pre-kickoff)`);
      }
    }

    console.log(`[GOTW] NP awarded - Owners: ${ownerRewards.length}, Voters: ${voterRewards.length}`);

    // Log audit
    db.auditLog(
      'GOTW_NP_AWARDED',
      null,
      `Awarded NP for GOTW ${gotwId}: ${ownerRewards.length} owners, ${voterRewards.length} voters`
    );

    return {
      success: true,
      ownerRewards,
      voterRewards,
      expiresAt: expiresAtISO
    };

  } catch (error) {
    console.error('[GOTW] Error awarding NP:', error);
    return { success: false, error: error.message };
  }
}

module.exports = {
  createPoll,
  lockPoll,
  tallyResults,
  awardNP,
  updateKickoff,
};
