/**
 * Integration Example for Enhanced Discord Bot
 * This file shows how to integrate all the new systems
 * Copy these snippets to your main bot.js file
 */

const { Client, GatewayIntentBits } = require('discord.js');
const persistence = require('./data/persistence');
const seasonManager = require('./data/season');
const notificationService = require('./services/notifications');
const roleManager = require('./services/roleManager');
const { dataStore } = require('./data/store');

// Initialize Discord client with required intents
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.DirectMessages
    ]
});

// Bot ready event with enhanced initialization
client.once('ready', async () => {
    console.log(`✅ ${client.user.tag} is online!`);
    
    // Initialize services
    notificationService.initialize(client);
    roleManager.initialize(client);
    
    // Load persistent data
    const loadedData = await persistence.initialize();
    if (loadedData) {
        Object.assign(dataStore, loadedData);
        console.log('📂 Persistent data loaded');
    }
    
    // Initialize season manager
    seasonManager.initialize(dataStore.seasonData);
    
    // Set bot status to show prize pool
    client.user.setActivity(`Prize Pool: $${dataStore.prizePool.total}`, { type: 'WATCHING' });
    
    // Start periodic tasks
    startPeriodicTasks();
});

/**
 * Start periodic background tasks
 */
function startPeriodicTasks() {
    // Update bot status every 5 minutes with current prize pool
    setInterval(() => {
        client.user.setActivity(`Prize Pool: $${dataStore.prizePool.total}`, { type: 'WATCHING' });
    }, 5 * 60 * 1000);
    
    // Clean old data weekly
    setInterval(async () => {
        console.log('🧹 Starting weekly cleanup...');
        const { cleanupOldData } = require('./data/store');
        cleanupOldData(90); // Keep 90 days of data
        await persistence.forceSave();
    }, 7 * 24 * 60 * 60 * 1000); // Weekly
    
    // Backup reminder for commissioners
    setInterval(async () => {
        const backups = await persistence.getBackupList();
        if (backups.length === 0) {
            notificationService.sendCommissionerReminder(
                '📦 No recent backups found. Consider running `/admin force-save` to create a backup.'
            );
        }
    }, 24 * 60 * 60 * 1000); // Daily
    
    // Trade deadline warnings
    setInterval(() => {
        const weeksUntilDeadline = seasonManager.getWeeksUntilDeadline();
        
        if (weeksUntilDeadline <= 2 && weeksUntilDeadline > 0) {
            // Notify all team owners about approaching deadline
            Object.entries(dataStore.users).forEach(([userId, userData]) => {
                if (userData.team) {
                    notificationService.notifyTradeDeadline(userId, weeksUntilDeadline);
                }
            });
        }
    }, 24 * 60 * 60 * 1000); // Daily check
}

/**
 * Enhanced command handler with role verification
 */
client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;
    
    const { commandName } = interaction;
    
    try {
        // Role verification for dev shop commands
        if (commandName === 'buy-upgrade' || commandName === 'devshop') {
            const { getUserData } = require('./data/store');
            const userData = getUserData(interaction.user.id);
            
            if (userData.team && interaction.guild) {
                await roleManager.verifyTeamRole(
                    interaction.guild, 
                    interaction.user.id, 
                    userData.team
                );
            }
        }
        
        // Check if user is frozen
        if (['buy-upgrade', 'buy-all', 'claim', 'bid'].includes(commandName)) {
            const { getUserData } = require('./data/store');
            const userData = getUserData(interaction.user.id);
            
            if (userData.frozen) {
                const frozenEmbed = new EmbedBuilder()
                    .setColor(0xFF0000)
                    .setTitle('🔒 Account Frozen')
                    .setDescription('Your account has been temporarily frozen.')
                    .addFields(
                        { name: 'Reason', value: userData.frozenReason || 'No reason provided', inline: false },
                        { name: 'Frozen By', value: userData.frozenBy ? `<@${userData.frozenBy}>` : 'System', inline: true },
                        { name: 'Contact', value: 'Please contact a commissioner', inline: true }
                    );
                
                return await interaction.reply({ embeds: [frozenEmbed], ephemeral: true });
            }
        }
        
        // Route commands to appropriate handlers
        switch (commandName) {
            // Dev shop commands
            case 'devshop':
                const { DevShopCommands } = require('./commands/devshop');
                await DevShopCommands.showDevShop(interaction);
                break;
                
            case 'buy-upgrade':
                const { DevShopCommands: DevShop } = require('./commands/devshop');
                await DevShop.buyUpgrade(interaction);
                break;
                
            case 'buy-all':
                const { DevShopCommands: DevShopAll } = require('./commands/devshop');
                await DevShopAll.buyAll(interaction);
                break;
                
            case 'upgrade-limits':
                const { DevShopCommands: DevShopLimits } = require('./commands/devshop');
                await DevShopLimits.showUpgradeLimits(interaction);
                break;
                
            // Team commands
            case 'teamstore':
                const { TeamCommands } = require('./commands/teams');
                await TeamCommands.showTeamStore(interaction);
                break;
                
            case 'claim':
                const { TeamCommands: TeamClaim } = require('./commands/teams');
                await TeamClaim.claimTeam(interaction);
                break;
                
            // Trade commands
            case 'submit-trade':
                const { TradeCommands } = require('./commands/trades');
                await TradeCommands.submitTrade(interaction);
                break;
                
            // Admin commands
            case 'transfer-team':
                const { AdminCommands } = require('./commands/admin');
                await AdminCommands.transferTeam(interaction);
                break;
                
            case 'remove-team':
                const { AdminCommands: AdminRemove } = require('./commands/admin');
                await AdminRemove.removeTeam(interaction);
                break;
                
            case 'freeze-user':
                const { AdminCommands: AdminFreeze } = require('./commands/admin');
                await AdminFreeze.freezeUser(interaction);
                break;
                
            case 'refund-upgrade':
                const { AdminCommands: AdminRefund } = require('./commands/admin');
                await AdminRefund.refundUpgrade(interaction);
                break;
                
            case 'reset-season':
                const { AdminCommands: AdminReset } = require('./commands/admin');
                await AdminReset.resetSeason(interaction);
                break;
                
            case 'set-week':
                const { AdminCommands: AdminWeek } = require('./commands/admin');
                await AdminWeek.setWeek(interaction);
                break;
                
            case 'force-save':
                const { AdminCommands: AdminSave } = require('./commands/admin');
                await AdminSave.forceSave(interaction);
                break;
                
            case 'league-stats':
                const { AdminCommands: AdminStats } = require('./commands/admin');
                await AdminStats.leagueStats(interaction);
                break;
                
            case 'view-backups':
                const { AdminCommands: AdminBackups } = require('./commands/admin');
                await AdminBackups.viewBackups(interaction);
                break;
                
            case 'clean-data':
                const { AdminCommands: AdminClean } = require('./commands/admin');
                await AdminClean.cleanData(interaction);
                break;
                
            default:
                await interaction.reply({ content: 'Command not found!', ephemeral: true });
        }
        
        // Auto-save after every 10th command
        if (dataStore.sessionData.transactionCount % 10 === 0) {
            persistence.forceSave();
        }
        
    } catch (error) {
        console.error(`Error executing ${commandName}:`, error);
        
        const errorEmbed = new EmbedBuilder()
            .setColor(0xFF0000)
            .setTitle('❌ Command Error')
            .setDescription('An error occurred while executing this command.')
            .setFooter({ text: 'Please try again or contact an administrator' })
            .setTimestamp();
        
        if (interaction.replied || interaction.deferred) {
            await interaction.editReply({ embeds: [errorEmbed] });
        } else {
            await interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }
    }
});

/**
 * Enhanced graceful shutdown with data persistence
 */
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down bot...');
    
    // Stop auto-save
    persistence.stopAutoSave();
    
    // Force final save
    console.log('💾 Saving final data...');
    await persistence.forceSave();
    
    // Archive current session if significant activity
    const { sessionData } = dataStore;
    if (sessionData.transactionCount > 10 || sessionData.upgradeCount > 5) {
        const sessionName = `shutdown-${new Date().toISOString().split('T')[0]}`;
        await persistence.archiveSeason(sessionName);
        console.log('📦 Session archived');
    }
    
    // Disconnect client
    client.destroy();
    console.log('✅ Bot shutdown complete');
    process.exit(0);
});

/**
 * Slash command registration
 * Add these to your deploy-commands.js file
 */
const commands = [
    // Enhanced dev shop commands
    {
        name: 'devshop',
        description: 'View the dev shop for your tier'
    },
    {
        name: 'buy-upgrade',
        description: 'Purchase an upgrade for a player',
        options: [
            {
                name: 'upgrade',
                description: 'Type of upgrade',
                type: 3, // STRING
                required: true,
                choices: [
                    { name: 'X-Factor', value: 'xfactor' },
                    { name: 'Superstar', value: 'superstar' },
                    { name: 'Speed +1', value: 'speed' },
                    { name: 'Awareness +5', value: 'awareness' },
                    { name: 'Physical +3', value: 'physical' }
                ]
            },
            {
                name: 'player',
                description: 'Player name to upgrade',
                type: 3, // STRING
                required: true
            }
        ]
    },
    {
        name: 'buy-all',
        description: 'Purchase full upgrade package (25% discount)'
    },
    {
        name: 'upgrade-limits',
        description: 'Check your remaining upgrade limits'
    },
    
    // Enhanced team commands
    {
        name: 'teamstore',
        description: 'View available teams by tier'
    },
    {
        name: 'claim',
        description: 'Claim a team',
        options: [
            {
                name: 'team',
                description: 'Team name to claim',
                type: 3, // STRING
                required: true
            }
        ]
    },
    
    // Enhanced trade commands
    {
        name: 'submit-trade',
        description: 'Submit a trade for commissioner approval',
        options: [
            {
                name: 'from',
                description: 'User trading away',
                type: 6, // USER
                required: true
            },
            {
                name: 'to',
                description: 'User receiving',
                type: 6, // USER
                required: true
            },
            {
                name: 'details',
                description: 'Trade details',
                type: 3, // STRING
                required: true
            }
        ]
    },
    
    // New admin commands
    {
        name: 'transfer-team',
        description: 'Transfer team from one user to another (Commissioner only)',
        options: [
            {
                name: 'from',
                description: 'Current team owner',
                type: 6, // USER
                required: true
            },
            {
                name: 'to',
                description: 'New team owner',
                type: 6, // USER
                required: true
            },
            {
                name: 'reason',
                description: 'Reason for transfer',
                type: 3, // STRING
                required: false
            }
        ]
    },
    {
        name: 'remove-team',
        description: 'Remove team from user (Commissioner only)',
        options: [
            {
                name: 'user',
                description: 'User to remove team from',
                type: 6, // USER
                required: true
            },
            {
                name: 'reason',
                description: 'Reason for removal',
                type: 3, // STRING
                required: false
            },
            {
                name: 'refund',
                description: 'Refund team cost',
                type: 5, // BOOLEAN
                required: false
            }
        ]
    },
    {
        name: 'freeze-user',
        description: 'Freeze/unfreeze user transactions (Commissioner only)',
        options: [
            {
                name: 'user',
                description: 'User to freeze/unfreeze',
                type: 6, // USER
                required: true
            },
            {
                name: 'freeze',
                description: 'True to freeze, false to unfreeze',
                type: 5, // BOOLEAN
                required: true
            },
            {
                name: 'reason',
                description: 'Reason for action',
                type: 3, // STRING
                required: false
            }
        ]
    },
    {
        name: 'refund-upgrade',
        description: 'Refund a player upgrade (Commissioner only)',
        options: [
            {
                name: 'user',
                description: 'User to refund',
                type: 6, // USER
                required: true
            },
            {
                name: 'player',
                description: 'Player name to refund',
                type: 3, // STRING
                required: true
            },
            {
                name: 'reason',
                description: 'Reason for refund',
                type: 3, // STRING
                required: false
            }
        ]
    },
    {
        name: 'reset-season',
        description: 'Reset season and archive data (Commissioner only)',
        options: [
            {
                name: 'name',
                description: 'New season name',
                type: 3, // STRING
                required: true
            },
            {
                name: 'confirm',
                description: 'Confirm reset (required)',
                type: 5, // BOOLEAN
                required: false
            }
        ]
    },
    {
        name: 'set-week',
        description: 'Set current week (Commissioner only)',
        options: [
            {
                name: 'week',
                description: 'Week number',
                type: 4, // INTEGER
                required: true,
                min_value: 1,
                max_value: 18
            }
        ]
    },
    {
        name: 'force-save',
        description: 'Force save all data (Commissioner only)'
    },
    {
        name: 'league-stats',
        description: 'View league statistics (Commissioner only)'
    },
    {
        name: 'view-backups',
        description: 'View available backups (Commissioner only)'
    },
    {
        name: 'clean-data',
        description: 'Clean old data (Commissioner only)',
        options: [
            {
                name: 'days',
                description: 'Days of data to keep (default: 90)',
                type: 4, // INTEGER
                required: false,
                min_value: 30,
                max_value: 365
            }
        ]
    }
];

module.exports = { client, commands };