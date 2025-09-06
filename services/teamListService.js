const { EmbedBuilder } = require('discord.js');
const { loadData } = require('./storage');
const { teams, teamUtils, getTierDisplay, getTierColor } = require('../data/teams');
const config = require('../config');

class TeamListService {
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
            .setColor(0x0099FF)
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
            
            // Sort teams and check ownership
            tierTeams.forEach(teamName => {
                const owner = this.findTeamOwner(teamName, userData);
                const teamLogo = teamUtils.getTeamLogo(teamName);
                const teamAbbr = teamUtils.getTeamAbbreviation(teamName);
                const teamPrice = teamUtils.getTeamPrice(teamName);
                const teamEmoji = teamUtils.getTeamEmoji(teamName);
                
                const teamDisplay = {
                    name: teamName,
                    abbr: teamAbbr,
                    price: teamPrice,
                    logo: teamLogo,
                    emoji: teamEmoji,
                    owner: owner
                };
                
                if (owner) {
                    claimedTeams.push(teamDisplay);
                } else {
                    availableTeams.push(teamDisplay);
                }
            });
            
            // Add available teams field
            if (availableTeams.length > 0) {
                const availableText = availableTeams.map(team => 
                    `${team.emoji} **${team.name}** (${team.abbr}) - $${team.price}`
                ).join('\n');
                
                embed.addFields({
                    name: `🟢 Available (${availableTeams.length})`,
                    value: availableText || 'None',
                    inline: false
                });
            }
            
            // Add claimed teams field  
            if (claimedTeams.length > 0) {
                const claimedText = claimedTeams.map(team => 
                    `${team.emoji} **${team.name}** (${team.abbr}) - <@${team.owner}>`
                ).join('\n');
                
                embed.addFields({
                    name: `🔴 Claimed (${claimedTeams.length})`,
                    value: claimedText,
                    inline: false
                });
            }
            
            // Add team logos as thumbnail for the first team in tier
            if (tierTeams.length > 0) {
                const firstTeamLogo = teamUtils.getTeamLogo(tierTeams[0]);
                if (firstTeamLogo) {
                    embed.setThumbnail(firstTeamLogo);
                }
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
                    value: `**Teams Claimed:** ${claimedTeams}/${totalTeams}\n**Teams Available:** ${totalTeams - claimedTeams}\n**Total Value:** $${totalValue}`,
                    inline: true
                }
            );
        
        // Add tier breakdown
        let tierBreakdown = '';
        for (const [tier, stats] of Object.entries(tierStats)) {
            const tierInfo = getTierDisplay(tier);
            tierBreakdown += `${tierInfo.emoji} **${tier}:** ${stats.claimed}/${stats.claimed + stats.available} claimed ($${stats.totalValue})\n`;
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
            // Clear existing messages in the channel
            const messages = await channel.messages.fetch({ limit: 50 });
            if (messages.size > 0) {
                // Delete old messages (bulk delete for efficiency)
                const messagesToDelete = messages.filter(msg => 
                    msg.author.id === guild.client.user.id && 
                    (Date.now() - msg.createdTimestamp) < 1209600000 // 14 days old limit for bulk delete
                );
                
                if (messagesToDelete.size > 1) {
                    await channel.bulkDelete(messagesToDelete);
                } else if (messagesToDelete.size === 1) {
                    await messagesToDelete.first().delete();
                }
                
                // Delete any remaining old messages individually
                const remainingMessages = await channel.messages.fetch({ limit: 10 });
                for (const msg of remainingMessages.values()) {
                    if (msg.author.id === guild.client.user.id) {
                        await msg.delete();
                    }
                }
            }
            
            // Generate and post new team list
            const embeds = this.generateTeamListEmbeds();
            
            // Post embeds (Discord has a limit of 10 embeds per message)
            const maxEmbedsPerMessage = 10;
            for (let i = 0; i < embeds.length; i += maxEmbedsPerMessage) {
                const embedBatch = embeds.slice(i, i + maxEmbedsPerMessage);
                await channel.send({ embeds: embedBatch });
            }
            
            console.log(`✅ Team list updated in ${channel.name}`);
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
                
                const status = owner ? '🔴 CLAIMED' : '🟢 AVAILABLE';
                const ownerText = owner ? ` by <@${owner}>` : '';
                
                output += `${status} ${teamName} (${abbr}) - $${price}${ownerText}\n`;
            });
        }
        
        return output;
    }
}

module.exports = new TeamListService();