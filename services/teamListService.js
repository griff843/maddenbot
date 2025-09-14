const { EmbedBuilder } = require('discord.js');
const { loadData } = require('./storage');
const { teams, tierPrices, teamUtils, getTierDisplay, getTierColor } = require('../data/teams');
const config = require('../config');
const teamClaimManager = require('./team-claim-manager');

class TeamListService {
    constructor() {
        this.refreshTimeout = null; // For debouncing all refresh calls
        this.pendingRefresh = false;
        this.lastRefreshTime = 0;
        this.refreshInterval = null; // Auto-refresh interval
    }

    /**
     * Debounced team list refresh - ALL calls should go through this
     */
    async scheduleRefresh(guild) {
        // Rate limit: Don't refresh more than once every 30 seconds
        const now = Date.now();
        if (now - this.lastRefreshTime < 30000 && this.pendingRefresh) {
            console.log('🛑 [TEAM LIST] Refresh rate-limited, skipping');
            return;
        }

        // Clear existing timeout
        if (this.refreshTimeout) {
            clearTimeout(this.refreshTimeout);
        }

        this.pendingRefresh = true;

        // Debounce by 5 seconds to batch multiple requests
        this.refreshTimeout = setTimeout(async () => {
            if (this.pendingRefresh) {
                try {
                    console.log('🔄 [TEAM LIST] Executing debounced refresh');
                    await this.postTeamList(guild);
                    this.lastRefreshTime = Date.now();
                    this.pendingRefresh = false;
                } catch (error) {
                    console.error('❌ [TEAM LIST] Refresh error:', error);
                    this.pendingRefresh = false;
                }
            }
        }, 5000); // 5 second debounce
    }

    /**
     * Generate team list embeds for display
     */
    generateTeamListEmbeds() {
        const userData = loadData('userData') || {};
        const embeds = [];
        
        // Main header embed
        const headerEmbed = new EmbedBuilder()
            .setTitle('🏈 NFL Team Availability')
            .setDescription('**Current team ownership status by tier**')
            .setColor(0x013369) // NFL official blue color
            .setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png') // NFL logo
            .setTimestamp();
            
        if (config.isTestMode()) {
            headerEmbed.setFooter({ text: '(TEST MODE)' });
        }
        
        embeds.push(headerEmbed);
        
        // Create embed for each tier
        for (const [tier, tierTeams] of Object.entries(teams)) {
            const tierInfo = getTierDisplay(tier);
            const embed = new EmbedBuilder()
                .setTitle(`${tierInfo.emoji} Tier ${tier.substring(1)} - ${tierInfo.name}`)
                .setDescription(tierInfo.description)
                .setColor(getTierColor(tier));
            
            let availableTeams = [];
            let claimedTeams = [];
            let reservedTeams = [];
            
            // Sort teams and check ownership/reservation status
            tierTeams.forEach(teamName => {
                const owner = this.findTeamOwner(teamName, userData);
                const reservedClaim = teamClaimManager.getReservedClaimByTeam(teamName);
                const teamLogo = teamUtils.getTeamLogo(teamName);
                const teamAbbr = teamUtils.getTeamAbbreviation(teamName);
                const teamPrice = teamUtils.getTeamPrice(teamName);
                const teamDisplay = {
                    name: teamName,
                    abbr: teamAbbr,
                    price: teamPrice,
                    logo: teamLogo,
                    owner: owner,
                    reservedBy: reservedClaim?.userId,
                    challengeDeadline: reservedClaim?.challengeDeadline
                };
                
                if (owner) {
                    claimedTeams.push(teamDisplay);
                } else if (reservedClaim) {
                    reservedTeams.push(teamDisplay);
                } else {
                    availableTeams.push(teamDisplay);
                }
            });
            
            // Add available teams field with improved formatting
            if (availableTeams.length > 0) {
                const availableText = availableTeams.map(team => {
                    return `**${team.name}** (${team.abbr}) - $${team.price}`;
                }).join('\n');
                
                embed.addFields({
                    name: `🟢 Available (${availableTeams.length})`,
                    value: availableText || 'None',
                    inline: false
                });
            }
            
            // Add reserved teams field with challenge window info
            if (reservedTeams.length > 0) {
                const reservedText = reservedTeams.map(team => {
                    const challengeExpires = Math.floor(team.challengeDeadline / 1000);
                    return `**${team.name}** (${team.abbr}) - <@${team.reservedBy}> (<t:${challengeExpires}:R>)`;
                }).join('\n');
                
                embed.addFields({
                    name: `🟡 Reserved - Challenge Window (${reservedTeams.length})`,
                    value: reservedText,
                    inline: false
                });
            }
            
            // Add claimed teams field with improved formatting
            if (claimedTeams.length > 0) {
                const claimedText = claimedTeams.map(team => {
                    return `**${team.name}** (${team.abbr}) - <@${team.owner}>`;
                }).join('\n');
                
                embed.addFields({
                    name: `🔴 Claimed (${claimedTeams.length})`,
                    value: claimedText,
                    inline: false
                });
            }
            
            // Use individual team logos when available
            // For multiple teams, use the first team's logo or NFL logo as fallback
            if (tierTeams.length > 0) {
                const firstTeam = tierTeams[0];
                const firstTeamLogo = teamUtils.getTeamLogo(firstTeam);
                embed.setThumbnail(firstTeamLogo || 'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
            } else {
                embed.setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png');
            }
            
            if (config.isTestMode()) {
                embed.setFooter({ text: '(TEST MODE)' });
            }
            
            embeds.push(embed);
        }
        
        // Add summary embed
        const summary = this.generateSummary(userData);
        embeds.push(summary);
        
        return embeds;
    }
    
    /**
     * Find the owner of a specific team
     */
    findTeamOwner(teamName, userData = null) {
        // Check both userData format and teams format for compatibility
        if (!userData) {
            userData = loadData('userData') || {};
        }
        
        // Check userData format first (new format)
        for (const [userId, userInfo] of Object.entries(userData)) {
            if (userInfo.team === teamName) {
                return userId;
            }
        }
        
        // Check teams format (current team service format)
        const teamsData = loadData('teams') || {};
        const teamData = teamsData[teamName];
        if (teamData && teamData.ownerId) {
            return teamData.ownerId;
        }
        
        return null;
    }
    
    /**
     * Generate summary statistics
     */
    generateSummary(userData = null) {
        if (!userData) {
            userData = loadData('userData') || {};
        }
        
        let totalTeams = 0;
        let claimedTeams = 0;
        let totalValue = 0;
        const tierStats = {};
        
        // Initialize tier stats
        for (const tier of Object.keys(teams)) {
            tierStats[tier] = {
                available: teams[tier].length,
                claimed: 0,
                totalValue: 0
            };
        }
        
        // Count claimed teams and calculate values
        // First check userData format
        for (const [userId, userInfo] of Object.entries(userData)) {
            if (userInfo.team) {
                const tier = teamUtils.getTeamTier(userInfo.team);
                const price = teamUtils.getTeamPrice(userInfo.team);
                
                claimedTeams++;
                totalValue += price;
                
                if (tier && tierStats[tier]) {
                    tierStats[tier].claimed++;
                    tierStats[tier].available--;
                    tierStats[tier].totalValue += price;
                }
            }
        }
        
        // Also check teams format (current team service format)
        const teamsData = loadData('teams') || {};
        for (const [teamName, teamData] of Object.entries(teamsData)) {
            if (teamData.ownerId) {
                // Skip if already counted from userData
                const alreadyCounted = Object.values(userData).some(user => user.team === teamName);
                if (alreadyCounted) continue;
                
                const tier = teamUtils.getTeamTier(teamName);
                const price = teamUtils.getTeamPrice(teamName);
                
                claimedTeams++;
                totalValue += price;
                
                if (tier && tierStats[tier]) {
                    tierStats[tier].claimed++;
                    tierStats[tier].available--;
                    tierStats[tier].totalValue += price;
                }
            }
        }
        
        totalTeams = Object.values(teams).flat().length;
        
        const summaryEmbed = new EmbedBuilder()
            .setTitle('📊 League Summary')
            .setColor(0x00FF00)
            .addFields(
                {
                    name: 'Overall Status',
                    value: `**Teams Claimed:** ${claimedTeams}/${totalTeams}\n**Teams Available:** ${totalTeams - claimedTeams}`,
                    inline: true
                }
            );
        
        // Add tier breakdown
        let tierBreakdown = '';
        for (const [tier, stats] of Object.entries(tierStats)) {
            const tierInfo = getTierDisplay(tier);
            tierBreakdown += `${tierInfo.emoji} **${tier}:** ${stats.claimed}/${stats.claimed + stats.available} claimed\n`;
        }
        
        summaryEmbed.addFields({
            name: 'By Tier',
            value: tierBreakdown,
            inline: true
        });
        
        if (config.isTestMode()) {
            summaryEmbed.setFooter({ text: '(TEST MODE)' });
        }
        
        summaryEmbed.setTimestamp();
        
        return summaryEmbed;
    }

    /**
     * Generate enhanced team store embeds with individual team logos
     * This is optimized for the team store command with better visual presentation
     */
    generateTeamStoreEmbeds() {
        const userData = loadData('userData') || {};
        const embeds = [];
        
        // Enhanced header embed for team store
        const headerEmbed = new EmbedBuilder()
            .setTitle('🏪 NFL Team Store')
            .setDescription('**Browse and claim teams by tier**\n\n*Click on a team name to see details and claim options*')
            .setColor(0x013369) // NFL official blue color
            .setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png')
            .addFields({
                name: '💰 Pricing Structure',
                value: [
                    '👑 **Tier 1 (Elite)**: $50 - Bid Only',
                    '⭐ **Tier 2 (Competitive)**: $40',
                    '🔥 **Tier 3 (Wild Card)**: $30', 
                    '🎯 **Tier 4 (Rebuilding)**: $15'
                ].join('\n'),
                inline: false
            })
            .addFields({
                name: '📋 How to Claim',
                value: [
                    '• Use `/team claim <team-name>` to claim available teams',
                    '• Tier 1 teams require bidding participation',
                    '• Payment options: PayPal, Zelle, Chime, Cash App',
                    '• Claimed teams start bid wars if challenged'
                ].join('\n'),
                inline: false
            })
            .setTimestamp();
            
        if (config.isTestMode()) {
            headerEmbed.setFooter({ text: '(TEST MODE) Team Store' });
        } else {
            headerEmbed.setFooter({ text: 'NFL Fantasy League Team Store' });
        }
        
        embeds.push(headerEmbed);
        
        // Create enhanced embeds for each tier with individual team presentations
        for (const [tier, tierTeams] of Object.entries(teams)) {
            const tierInfo = getTierDisplay(tier);
            
            let availableTeams = [];
            let claimedTeams = [];
            
            // Sort teams and check ownership
            tierTeams.forEach(teamName => {
                const owner = this.findTeamOwner(teamName, userData);
                const teamData = {
                    name: teamName,
                    abbr: teamUtils.getTeamAbbreviation(teamName),
                    price: teamUtils.getTeamPrice(teamName),
                    logo: teamUtils.getTeamLogo(teamName),
                    color: teamUtils.getTeamColor(teamName),
                    owner: owner
                };
                
                if (owner) {
                    claimedTeams.push(teamData);
                } else {
                    availableTeams.push(teamData);
                }
            });
            
            // Create separate embeds for available and claimed teams in this tier
            if (availableTeams.length > 0) {
                const availableEmbed = new EmbedBuilder()
                    .setTitle(`${tierInfo.emoji} Tier ${tier.substring(1)} - Available Teams`)
                    .setDescription(`${tierInfo.description} | **Price: $${tierPrices[tier]}**`)
                    .setColor(getTierColor(tier));
                
                // Add each available team as a separate field with logo
                availableTeams.forEach((team, index) => {
                    const fieldName = `🟢 ${team.name} (${team.abbr})`;
                    const fieldValue = [
                        `**Price:** $${team.price}`,
                        `**Conference:** ${teamUtils.getTeamConference(team.name)}`,
                        `**Division:** ${teamUtils.getTeamDivision(team.name)}`,
                        `**Status:** 🟢 Ready to claim`
                    ].join('\n');
                    
                    availableEmbed.addFields({
                        name: fieldName,
                        value: fieldValue,
                        inline: true
                    });
                    
                    // Set thumbnail to first available team's logo for visual appeal
                    if (index === 0 && team.logo) {
                        availableEmbed.setThumbnail(team.logo);
                    }
                });
                
                if (config.isTestMode()) {
                    availableEmbed.setFooter({ text: '(TEST MODE) Available Teams' });
                } else {
                    availableEmbed.setFooter({ 
                        text: `Use /team claim <team-name> to claim • ${availableTeams.length} available`
                    });
                }
                
                embeds.push(availableEmbed);
            }
            
            // Create claimed teams embed if any
            if (claimedTeams.length > 0) {
                const claimedEmbed = new EmbedBuilder()
                    .setTitle(`${tierInfo.emoji} Tier ${tier.substring(1)} - Claimed Teams`)
                    .setDescription(`${tierInfo.description} | **Original Price: $${tierPrices[tier]}**`)
                    .setColor(0x8B0000); // Dark red for claimed
                
                // Add each claimed team as a separate field
                claimedTeams.forEach((team, index) => {
                    const fieldName = `🔴 ${team.name} (${team.abbr})`;
                    const fieldValue = [
                        `**Owner:** <@${team.owner}>`,
                        `**Conference:** ${teamUtils.getTeamConference(team.name)}`,
                        `**Division:** ${teamUtils.getTeamDivision(team.name)}`,
                        `**Status:** 🔴 Challenge via bid war`
                    ].join('\n');
                    
                    claimedEmbed.addFields({
                        name: fieldName,
                        value: fieldValue,
                        inline: true
                    });
                    
                    // Set thumbnail to first claimed team's logo
                    if (index === 0 && team.logo) {
                        claimedEmbed.setThumbnail(team.logo);
                    }
                });
                
                if (config.isTestMode()) {
                    claimedEmbed.setFooter({ text: '(TEST MODE) Claimed Teams' });
                } else {
                    claimedEmbed.setFooter({ 
                        text: `Challenge via /team claim to start bid war • ${claimedTeams.length} claimed`
                    });
                }
                
                embeds.push(claimedEmbed);
            }
        }
        
        // Add enhanced summary embed
        const summary = this.generateEnhancedSummary(userData);
        embeds.push(summary);
        
        return embeds;
    }

    /**
     * Generate enhanced summary with better visual presentation
     */
    generateEnhancedSummary(userData = null) {
        if (!userData) {
            userData = loadData('userData') || {};
        }
        
        let totalTeams = 0;
        let claimedTeams = 0;
        let totalValue = 0;
        const tierStats = {};
        
        // Initialize tier stats
        for (const tier of Object.keys(teams)) {
            tierStats[tier] = {
                available: teams[tier].length,
                claimed: 0,
                totalValue: 0
            };
        }
        
        // Count claimed teams and calculate values (same logic as original)
        for (const [userId, userInfo] of Object.entries(userData)) {
            if (userInfo.team) {
                const tier = teamUtils.getTeamTier(userInfo.team);
                const price = teamUtils.getTeamPrice(userInfo.team);
                
                claimedTeams++;
                totalValue += price;
                
                if (tier && tierStats[tier]) {
                    tierStats[tier].claimed++;
                    tierStats[tier].available--;
                    tierStats[tier].totalValue += price;
                }
            }
        }
        
        // Also check teams format
        const teamsData = loadData('teams') || {};
        for (const [teamName, teamData] of Object.entries(teamsData)) {
            if (teamData.ownerId) {
                const alreadyCounted = Object.values(userData).some(user => user.team === teamName);
                if (alreadyCounted) continue;
                
                const tier = teamUtils.getTeamTier(teamName);
                const price = teamUtils.getTeamPrice(teamName);
                
                claimedTeams++;
                totalValue += price;
                
                if (tier && tierStats[tier]) {
                    tierStats[tier].claimed++;
                    tierStats[tier].available--;
                    tierStats[tier].totalValue += price;
                }
            }
        }
        
        totalTeams = Object.values(teams).flat().length;
        
        const summaryEmbed = new EmbedBuilder()
            .setTitle('📊 Team Store Summary')
            .setDescription('**Complete league ownership status and statistics**')
            .setColor(0x00AA00) // Green for summary
            .setThumbnail('https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png')
            .addFields(
                {
                    name: '🏈 Overall League Status',
                    value: [
                        `**Total Teams:** ${totalTeams}`,
                        `**Teams Claimed:** ${claimedTeams}`,
                        `**Teams Available:** ${totalTeams - claimedTeams}`,
                        `**League Value:** $${totalValue.toLocaleString()}`
                    ].join('\n'),
                    inline: true
                }
            );
        
        // Enhanced tier breakdown with visual indicators
        let tierBreakdown = '';
        for (const [tier, stats] of Object.entries(tierStats)) {
            const tierInfo = getTierDisplay(tier);
            const availabilityBar = this.createAvailabilityBar(stats.claimed, stats.claimed + stats.available);
            tierBreakdown += `${tierInfo.emoji} **Tier ${tier.substring(1)}**: ${stats.claimed}/${stats.claimed + stats.available} ${availabilityBar}\n`;
            tierBreakdown += `   💰 Revenue: $${stats.totalValue.toLocaleString()}\n\n`;
        }
        
        summaryEmbed.addFields({
            name: '📈 Tier Breakdown',
            value: tierBreakdown.trim(),
            inline: true
        });

        // Add quick stats
        const availabilityPercentage = Math.round((claimedTeams / totalTeams) * 100);
        summaryEmbed.addFields({
            name: '⚡ Quick Stats',
            value: [
                `**League Completion:** ${availabilityPercentage}%`,
                `**Most Popular Tier:** ${this.getMostPopularTier(tierStats)}`,
                `**Average Team Value:** $${Math.round(totalValue / Math.max(claimedTeams, 1))}`,
                `**Remaining Revenue:** $${((totalTeams - claimedTeams) * 25).toLocaleString()}`
            ].join('\n'),
            inline: false
        });
        
        if (config.isTestMode()) {
            summaryEmbed.setFooter({ text: '(TEST MODE) Team Store Summary' });
        } else {
            summaryEmbed.setFooter({ text: 'Live stats • Updated in real-time' });
        }
        
        summaryEmbed.setTimestamp();
        
        return summaryEmbed;
    }

    /**
     * Create a visual availability bar
     */
    createAvailabilityBar(claimed, total) {
        const percentage = claimed / total;
        const barLength = 8;
        const filledBars = Math.round(percentage * barLength);
        const emptyBars = barLength - filledBars;
        
        return '🟩'.repeat(filledBars) + '⬜'.repeat(emptyBars);
    }

    /**
     * Get the most popular tier based on claim percentage
     */
    getMostPopularTier(tierStats) {
        let maxPercentage = 0;
        let popularTier = 'T1';
        
        for (const [tier, stats] of Object.entries(tierStats)) {
            const total = stats.claimed + stats.available;
            const percentage = total > 0 ? stats.claimed / total : 0;
            if (percentage > maxPercentage) {
                maxPercentage = percentage;
                popularTier = tier;
            }
        }
        
        const tierInfo = getTierDisplay(popularTier);
        return `Tier ${popularTier.substring(1)} ${tierInfo.emoji}`;
    }
    
    /**
     * Post or update team list in the designated channel
     */
    async postTeamList(guild) {
        const channelId = config.getChannel('TEAM_LIST_CHANNEL_ID');
        if (!channelId) {
            console.log('⚠️ TEAM_LIST_CHANNEL_ID not configured');
            return false;
        }

        const channel = guild.channels.cache.get(channelId);
        if (!channel) {
            console.log(`⚠️ Team list channel not found: ${channelId}`);
            return false;
        }

        try {
            // Try to find and EDIT existing message instead of deleting/reposting
            const messages = await channel.messages.fetch({ limit: 10 });
            const existingMessage = messages.find(msg =>
                msg.author.id === guild.client.user.id &&
                msg.embeds.length > 0
            );

            // Only delete messages if we're doing initial setup or message is corrupted
            if (!existingMessage) {
                const messagesToDelete = messages.filter(msg =>
                    msg.author.id === guild.client.user.id
                );

                for (const msg of messagesToDelete.values()) {
                    await msg.delete().catch(() => {});
                }
            }
            
            // Generate new team list embeds
            const embeds = this.generateTeamListEmbeds();

            // If we have an existing message, EDIT it instead of posting new
            if (existingMessage) {
                try {
                    // Edit the existing message with new embeds
                    await existingMessage.edit({ embeds: embeds.slice(0, 10) });
                    console.log(`✅ Team list EDITED (no notification) in ${channel.name}`);
                } catch (editError) {
                    // If edit fails, delete and repost
                    await existingMessage.delete().catch(() => {});
                    const embedBatch = embeds.slice(0, 10);
                    await channel.send({ embeds: embedBatch });
                    console.log(`✅ Team list reposted (edit failed) in ${channel.name}`);
                }
            } else {
                // First time posting - send new message
                const maxEmbedsPerMessage = 10;
                for (let i = 0; i < embeds.length; i += maxEmbedsPerMessage) {
                    const embedBatch = embeds.slice(i, i + maxEmbedsPerMessage);
                    await channel.send({ embeds: embedBatch });
                }
                console.log(`✅ Team list initially posted in ${channel.name}`);
            }
            return true;
            
        } catch (error) {
            console.error('❌ Error updating team list:', error);
            return false;
        }
    }
    
    /**
     * Get team list as a formatted string (for console/testing)
     */
    getFormattedTeamList() {
        const userData = loadData('userData') || {};
        let output = '\n🏈 NFL TEAM AVAILABILITY\n';
        output += '═'.repeat(40) + '\n';
        
        for (const [tier, tierTeams] of Object.entries(teams)) {
            const tierInfo = getTierDisplay(tier);
            output += `\n${tierInfo.emoji} TIER ${tier.substring(1)} - ${tierInfo.name.toUpperCase()}\n`;
            output += '-'.repeat(30) + '\n';
            
            tierTeams.forEach(teamName => {
                const owner = this.findTeamOwner(teamName, userData);
                const abbr = teamUtils.getTeamAbbreviation(teamName);
                const price = teamUtils.getTeamPrice(teamName);
                
                const status = owner ? 'CLAIMED' : 'AVAILABLE';
                const ownerText = owner ? ` by <@${owner}>` : '';
                
                output += `${status} ${teamName} (${abbr}) - $${price}${ownerText}\n`;
            });
        }

        return output;
    }

    /**
     * Initialize continuous team list refresh for pending claims (greatly reduced frequency)
     */
    initializeContinuousRefresh(client) {
        // DISABLED: Team list should only refresh on events, not on timers
        console.log('🚫 Team list auto-refresh DISABLED - now event-driven only');

        // Store client reference for event-driven refreshes
        this.client = client;
    }

    /**
     * Stop continuous refresh
     */
    stopContinuousRefresh() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
            console.log('⏹️ Team list continuous refresh stopped');
        }
    }
}

module.exports = new TeamListService();