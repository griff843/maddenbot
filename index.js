require('dotenv').config();
const { Client, GatewayIntentBits, Collection, Events, ActivityType } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { initializeStorage } = require('./services/storage');
const { DiscordPaymentDashboard } = require('./services/payments/discord-payment-dashboard');
const RateLimiter = require('./utils/rate-limiter');
const BackupManager = require('./utils/backup-manager');
const CommandRegistrationService = require('./services/command-registration');

// Validate configuration
try {
  config.validateRequired();
} catch (error) {
  console.error('Configuration error:', error.message);
  process.exit(1);
}

// Create Discord client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent
  ]
});

// Initialize commands collection
client.commands = new Collection();

// Load commands (with duplicate prevention)
const commandsPath = path.join(__dirname, 'commands');
const loadedCommands = new Set(); // Track loaded commands to prevent duplicates

function loadCommandsRecursively(dirPath) {
  const items = fs.readdirSync(dirPath);
  
  for (const item of items) {
    const itemPath = path.join(dirPath, item);
    const stat = fs.statSync(itemPath);
    
    if (stat.isDirectory()) {
      // Recursively load commands from subdirectories
      loadCommandsRecursively(itemPath);
    } else if (item.endsWith('.js')) {
      // Load command file
      try {
        const command = require(itemPath);
        
        if ('data' in command && 'execute' in command) {
          const commandName = command.data.name;
          
          // Check for duplicates
          if (loadedCommands.has(commandName)) {
            console.warn(`⚠️  Duplicate command found: ${commandName} at ${path.relative(__dirname, itemPath)} - SKIPPING`);
            continue;
          }
          
          client.commands.set(commandName, command);
          loadedCommands.add(commandName);
          console.log(`✅ Loaded command: ${commandName} from ${path.relative(__dirname, itemPath)}`);
        } else {
          console.warn(`⚠️  Command at ${itemPath} is missing required "data" or "execute" property.`);
        }
      } catch (error) {
        console.error(`❌ Failed to load command from ${itemPath}:`, error);
      }
    }
  }
}

loadCommandsRecursively(commandsPath);

console.log(`\n📊 Command loading complete: ${client.commands.size} commands loaded`);

// Event handlers
client.once(Events.ClientReady, async (readyClient) => {
  console.log(`✅ Bot ready! Logged in as ${readyClient.user.tag}`);
  console.log(`📊 Test Mode: ${config.isTestMode() ? 'ENABLED' : 'DISABLED'}`);
  
  // Initialize storage
  initializeStorage();
  console.log('💾 Storage initialized');
  
  // Initialize backup system
  BackupManager.init();
  
  // Initialize Discord Payment Dashboard
  try {
    global.paymentDashboard = new DiscordPaymentDashboard(client);
    console.log('💳 Discord Payment Dashboard initialized');
  } catch (error) {
    console.error('❌ Failed to initialize payment dashboard:', error);
  }
  
  // Initialize bidding system payment monitoring
  try {
    const paymentIntegration = require('./services/bidding/payment-integration');
    paymentIntegration.startMonitoring();
    console.log('🔄 Bidding payment monitoring started');
  } catch (error) {
    console.error('❌ Failed to start bidding payment monitoring:', error);
  }
  
  // Initialize team claim and bid payment managers
  try {
    const teamClaimManager = require('./services/team-claim-manager');
    const bidPaymentManager = require('./services/bid-payment-manager');
    
    await teamClaimManager.initializeTimers(client);
    await bidPaymentManager.initializeTimers(client);
    console.log('⏰ Payment deadline timers initialized');
  } catch (error) {
    console.error('❌ Failed to initialize payment deadline managers:', error);
  }
  
  // Set bot status
  await client.user.setActivity('Madden Franchise League', { type: ActivityType.Watching });
  
  // Automatically register commands
  try {
    console.log('🔄 Starting automatic command registration...');
    const commandService = new CommandRegistrationService(client);
    const registrationResult = await commandService.registerCommands();
    
    if (registrationResult.success) {
      if (registrationResult.skipped) {
        console.log('✅ Commands are up-to-date');
      } else {
        console.log(`✅ Commands registered successfully: ${registrationResult.count} commands`);
      }
    } else {
      console.warn('⚠️ Command registration failed:', registrationResult.error);
      console.warn('💡 Bot will continue running, but commands may need manual deployment');
    }
  } catch (regError) {
    console.error('❌ Automatic command registration error:', regError.message);
    console.warn('💡 Bot will continue running, but commands may need manual deployment');
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  // Handle slash commands
  if (interaction.isChatInputCommand()) {
    const command = interaction.client.commands.get(interaction.commandName);

    if (!command) {
      console.error(`No command matching ${interaction.commandName} was found.`);
      // Try to respond if possible
      try {
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({ 
            content: 'Command not found.', 
            flags: 64 // EPHEMERAL flag
          });
        }
      } catch (err) {
        console.error('Failed to send command not found message:', err);
      }
      return;
    }

    try {
      // Check rate limiting
      const rateCheck = RateLimiter.check(interaction.user.id, interaction.commandName);
      if (rateCheck.limited) {
        await interaction.reply({ 
          content: rateCheck.message, 
          ephemeral: true 
        });
        return;
      }
      
      console.log(`Executing command: ${interaction.commandName} for user: ${interaction.user.tag}`);
      await command.execute(interaction);
      console.log(`Command ${interaction.commandName} completed successfully`);
    } catch (error) {
      console.error(`Error executing command ${interaction.commandName}:`, error);
      console.error('Error stack:', error.stack);
      
      // Safe error response handling
      try {
        const errorMessage = {
          content: 'There was an error while executing this command!',
          flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
          // Already replied, can't do anything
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
  }
  // Handle button interactions
  else if (interaction.isButton()) {
    console.log(`🔲 Button clicked: ${interaction.customId} by ${interaction.user.tag}`);
    
    // EMERGENCY FIX: Simplified button handler with bulletproof error handling
    try {
      // Check for expired interactions first
      if (Date.now() - interaction.createdTimestamp > 900000) { // 15 minutes
        console.log('⚠️ Interaction expired, ignoring');
        return;
      }

      // Quick defer with timeout protection
      let deferred = false;
      try {
        if (!interaction.deferred && !interaction.replied) {
          await Promise.race([
            interaction.deferReply({ ephemeral: true }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Defer timeout')), 2000))
          ]);
          deferred = true;
        }
      } catch (deferError) {
        if (deferError.code === 10062 || deferError.message?.includes('expired')) {
          console.log('⚠️ Interaction expired during defer - ignoring');
          return;
        }
        console.log('⚠️ Defer failed, continuing without defer:', deferError.message);
      }

      const customId = interaction.customId;
      
      // BULLETPROOF ROUTING: Simple, fast routing with direct handlers
      
      // 1. COMMISSIONER APPROVAL BUTTONS (highest priority)
      if (customId.startsWith('approve_payment_') || customId.startsWith('reject_payment_') || customId.startsWith('mark_fulfilled_') || customId.startsWith('view_order_details_') || customId.startsWith('request_more_info_')) {
        try {
          const { CommissionerActionService } = require('./services/commissioner/commissioner-actions');
          const commissionerService = new CommissionerActionService();
          console.log('👔 Routing to commissioner actions (priority)');
          await commissionerService.handleCommissionerAction(interaction);
        } catch (error) {
          console.error('Error with commissioner action (priority):', error);
          await client.sendButtonError(interaction, deferred, 'Commissioner system error');
        }
        return;
      }

      // 2. TEAM PAYMENT BUTTONS 
      if (customId.includes('TEAM_CLAIM')) {
        const teamCommand = client.commands.get('team');
        if (teamCommand?.handleTeamPaymentMethodSelection) {
          console.log('🏈 Routing to team payment handler');
          await teamCommand.handleTeamPaymentMethodSelection(interaction);
        } else {
          await client.sendButtonError(interaction, deferred, 'Team payment handler not available');
        }
        return;
      }
      
      // 2. PAYMENT METHOD BUTTONS (paypal_, zelle_, etc.)
      if (/^(paypal|zelle|cashapp|chime|manual)_/.test(customId)) {
        const shopCommand = client.commands.get('shop');
        if (shopCommand?.handleButtonInteraction) {
          console.log('🛒 Routing to shop payment handler');
          await shopCommand.handleButtonInteraction(interaction);
        } else {
          await client.sendButtonError(interaction, deferred, 'Shop payment handler not available');
        }
        return;
      }
      
      // 3. CANCEL PAYMENT BUTTONS
      if (customId.startsWith('cancel_payment_')) {
        await this.handleCancelPayment(interaction, deferred);
        return;
      }
      
      // 4. ORDER STATUS BUTTONS
      if (/^(check_|cancel_|upload_|submit_payment_|view_transaction_).*/.test(customId)) {
        const isTeamOrder = customId.includes('team_');
        const targetCommand = isTeamOrder ? client.commands.get('team') : client.commands.get('shop');
        const handlerMethod = isTeamOrder ? 'handleButton' : 'handleButtonInteraction';
        
        if (targetCommand?.[handlerMethod]) {
          console.log(`📦 Routing to ${isTeamOrder ? 'team' : 'shop'} order handler`);
          await targetCommand[handlerMethod](interaction);
        } else {
          await client.sendButtonError(interaction, deferred, 'Order handler not available');
        }
        return;
      }
      
      // 5. STAFF/ADMIN BUTTONS (Including Commissioner Actions)
      if (/^(verify_|reject_|fulfill_|extend_|message_|view_|refund_|approve_payment_|reject_payment_|mark_fulfilled_|view_order_details_|request_more_info_)/.test(customId)) {
        // Handle new commissioner actions
        if (/^(approve_payment_|reject_payment_|mark_fulfilled_|view_order_details_|request_more_info_)/.test(customId)) {
          try {
            const { CommissionerActionService } = require('./services/commissioner/commissioner-actions');
            const commissionerService = new CommissionerActionService();
            console.log('👔 Routing to commissioner actions');
            await commissionerService.handleCommissionerAction(interaction);
          } catch (error) {
            console.error('Error with commissioner action:', error);
            await client.sendButtonError(interaction, deferred, 'Commissioner system error');
          }
        }
        // Handle existing staff dashboard buttons
        else if (global.paymentDashboard?.handleButtonInteraction) {
          console.log('👔 Routing to staff dashboard');
          await global.paymentDashboard.handleButtonInteraction(interaction);
        } else {
          await client.sendButtonError(interaction, deferred, 'Staff dashboard not available');
        }
        return;
      }
      
      // 6. OTHER COMMAND BUTTONS
      const commandRoutes = {
        'shop_': { cmd: 'shop', method: 'handleButtonInteraction' },
        'team_': { cmd: 'team', method: 'handleButton' },
        'pending_': { cmd: 'team', method: 'handleButton' },
        'devshop_': { cmd: 'admin', method: 'handleDevShopButton' },
        'rules_': { cmd: 'rules', method: 'handleButtonInteraction' }
      };
      
      for (const [prefix, route] of Object.entries(commandRoutes)) {
        if (customId.startsWith(prefix)) {
          const command = client.commands.get(route.cmd);
          if (command?.[route.method]) {
            console.log(`🎯 Routing to ${route.cmd} ${route.method}`);
            await command[route.method](interaction);
          } else {
            await client.sendButtonError(interaction, deferred, `${route.cmd} handler not available`);
          }
          return;
        }
      }
      
      // FALLBACK - Unknown button
      await client.sendButtonError(interaction, deferred, `Unknown button: ${customId}`);
      
    } catch (error) {
      console.error(`❌ Button error [${interaction.customId}]:`, error);
      await client.sendButtonError(interaction, interaction.deferred, error.message);
    }
  }
  // Handle select menu interactions
  else if (interaction.isStringSelectMenu()) {
    try {
      console.log(`Select menu interaction: ${interaction.customId} for user: ${interaction.user.tag}`);
      
      if (interaction.customId.startsWith('rules_')) {
        const rulesCommand = client.commands.get('rules');
        if (rulesCommand && rulesCommand.handleSelectMenuInteraction) {
          await rulesCommand.handleSelectMenuInteraction(interaction);
        } else {
          throw new Error('Rules select menu handler not found');
        }
      } else {
        // Generic select menu handler
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: 'Select menu interaction received but no handler found.',
            flags: 64 // EPHEMERAL flag
          });
        }
      }
    } catch (error) {
      console.error(`Error handling select menu interaction ${interaction.customId}:`, error);
      
      // Safe error response handling
      try {
        const errorMessage = {
          content: 'There was an error while processing this interaction!',
          flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
          console.error('Cannot send select menu error message - interaction already replied');
        } else if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else {
          await interaction.reply(errorMessage);
        }
      } catch (errorResponseError) {
        console.error('Failed to send select menu error message to user:', errorResponseError);
      }
    }
  }
  // Handle modal submit interactions
  else if (interaction.isModalSubmit()) {
    try {
      console.log(`Modal submit interaction: ${interaction.customId} for user: ${interaction.user.tag}`);
      
      if (interaction.customId.startsWith('rules_set_modal_')) {
        const rulesCommand = client.commands.get('rules');
        if (rulesCommand && rulesCommand.handleModalSubmit) {
          await rulesCommand.handleModalSubmit(interaction);
        } else {
          throw new Error('Rules modal handler not found');
        }
      } else if (interaction.customId.startsWith('shop_player_modal_')) {
        const shopCommand = client.commands.get('shop');
        if (shopCommand && shopCommand.handleModalSubmit) {
          await shopCommand.handleModalSubmit(interaction);
        } else {
          throw new Error('Shop modal handler not found');
        }
      } else if (interaction.customId.startsWith('reject_modal_')) {
        // Handle commissioner reject payment modal
        try {
          const { CommissionerActionService } = require('./services/commissioner/commissioner-actions');
          const commissionerService = new CommissionerActionService();
          console.log('👔 Routing to commissioner reject modal');
          await commissionerService.handleRejectModal(interaction);
        } catch (error) {
          console.error('Error with commissioner reject modal:', error);
          throw new Error('Commissioner modal handler error');
        }
      } else if (interaction.customId.startsWith('more_info_modal_')) {
        // Handle commissioner more info request modal
        try {
          const { CommissionerActionService } = require('./services/commissioner/commissioner-actions');
          const commissionerService = new CommissionerActionService();
          console.log('👔 Routing to commissioner more info modal');
          await commissionerService.handleMoreInfoModal(interaction);
        } catch (error) {
          console.error('Error with commissioner more info modal:', error);
          throw new Error('Commissioner modal handler error');
        }
      } else {
        // Generic modal handler
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: 'Modal submit interaction received but no handler found.',
            flags: 64 // EPHEMERAL flag
          });
        }
      }
    } catch (error) {
      console.error(`Error handling modal submit interaction ${interaction.customId}:`, error);
      
      // Safe error response handling
      try {
        const errorMessage = {
          content: 'There was an error while processing this modal submission!',
          flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
          console.error('Cannot send modal error message - interaction already replied');
        } else if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else {
          await interaction.reply(errorMessage);
        }
      } catch (errorResponseError) {
        console.error('Failed to send modal error message to user:', errorResponseError);
      }
    }
  }
  // Handle autocomplete interactions
  else if (interaction.isAutocomplete()) {
    const command = interaction.client.commands.get(interaction.commandName);

    if (!command) {
      console.error(`No command matching ${interaction.commandName} was found for autocomplete.`);
      return;
    }

    try {
      if (command.autocomplete) {
        await command.autocomplete(interaction);
      } else {
        // Respond with empty choices if no autocomplete handler
        await interaction.respond([]);
      }
    } catch (error) {
      console.error(`Error handling autocomplete for ${interaction.commandName}:`, error);
      // Always respond to autocomplete, even if empty
      try {
        if (!interaction.responded) {
          await interaction.respond([]);
        }
      } catch (responseError) {
        // Silently ignore if already responded
        if (responseError.code !== 40060) {
          console.error('Failed to send empty autocomplete response:', responseError);
        }
      }
    }
  }
});

// Message handler for DMs and bid war threads
client.on(Events.MessageCreate, async (message) => {
  try {
    // Skip bot messages
    if (message.author.bot) return;
    
    // Handle bid war threads (in guilds)
    if (message.guild && message.channel.isThread()) {
      console.log(`💬 Thread message from ${message.author.username}: "${message.content}" in thread ${message.channel.name} (${message.channel.id})`);
      
      // Check if this is a bid war thread
      const biddingService = require('./services/bidding');
      const activeBids = biddingService.getActiveBids();
      console.log(`🔍 Active bids:`, Object.keys(activeBids));
      
      // Find if this thread is a bid war thread
      const bidWar = Object.values(activeBids).find(bid => bid.threadId === message.channel.id);
      
      if (bidWar) {
        // Check if message is a bid command (!amount)
        const bidMatch = message.content.match(/^!(\d+)$/);
        if (bidMatch) {
          const amount = parseInt(bidMatch[1]);
          
          // Validate bid amount
          if (amount <= bidWar.currentBid) {
            await message.reply(`❌ Bid must be higher than current bid of $${bidWar.currentBid}. Minimum: $${bidWar.currentBid + bidWar.minIncrement}`);
            return;
          }
          
          if (amount < bidWar.currentBid + bidWar.minIncrement) {
            await message.reply(`❌ Minimum bid increment is $${bidWar.minIncrement}. Next minimum bid: $${bidWar.currentBid + bidWar.minIncrement}`);
            return;
          }
          
          // Process the bid
          const result = await biddingService.placeBid(bidWar.teamKey, message.author.id, amount, message.guild);
          
          if (result.success) {
            // Send success message with next minimum
            const nextMin = amount + bidWar.minIncrement;
            await message.reply(`✅ <@${message.author.id}> bid **$${amount}** • Next minimum: **$${nextMin}**`);
            
            // Update thread topic if possible
            try {
              await message.channel.setName(`${bidWar.teamKey} - $${amount} by ${message.author.username}`);
            } catch (err) {
              // Ignore if we can't update thread name
            }
          } else {
            await message.reply(`❌ ${result.error}`);
          }
          return;
        }
        
        // Check for other quick commands
        if (message.content.toLowerCase() === '!status') {
          await message.reply(`📊 **Current Status**\nTeam: ${bidWar.teamKey}\nCurrent Bid: $${bidWar.currentBid}\nCurrent Leader: <@${bidWar.currentBidder}>\nNext Minimum: $${bidWar.currentBid + bidWar.minIncrement}`);
          return;
        }
        
        if (message.content.toLowerCase() === '!help') {
          await message.reply(`**Quick Bid Commands:**\n\`!50\` - Place a bid for $50\n\`!status\` - Check current bid status\n\`!help\` - Show this help message\n\nOr use \`/bid place\` for full options`);
          return;
        }
      }
    }
    
    // Handle DMs (not from guilds)
    if (!message.guild) {
      // Import DM handler (lazy loading to avoid circular dependencies)
      const dmHandler = require('./services/bidding/dm-handler');
      
      // Try to process as sealed bid response
      const handled = await dmHandler.handleMessage(message);
      
      if (!handled) {
        // Not a sealed bid - could add other DM handlers here in the future
        console.log(`📩 Unhandled DM from ${message.author.tag}: "${message.content}"`);
      }
    }
  } catch (error) {
    console.error('Error handling DM:', error);
    
    // Try to send error message to user
    try {
      await message.reply({
        content: '❌ Sorry, there was an error processing your message. Please try again or contact an administrator.'
      });
    } catch (replyError) {
      console.error('Failed to send DM error reply:', replyError);
    }
  }
});

// Error handling
client.on(Events.Error, (error) => {
  console.error('Discord client error:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled promise rejection:', error);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Received SIGINT, shutting down gracefully...');
  
  // Stop bidding payment monitoring
  try {
    const paymentIntegration = require('./services/bidding/payment-integration');
    paymentIntegration.stopMonitoring();
    console.log('🛑 Bidding payment monitoring stopped');
  } catch (error) {
    console.error('Error stopping payment monitoring:', error);
  }

  // Run cleanup
  try {
    const biddingEnforcement = require('./services/bidding/enforcement');
    const biddingState = require('./services/bidding/state');
    biddingEnforcement.cleanup();
    biddingState.cleanup();
    console.log('🧹 Bidding system cleanup completed');
  } catch (error) {
    console.error('Error during bidding cleanup:', error);
  }
  
  if (client) {
    await client.destroy();
  }
  
  console.log('✅ Bot shut down successfully');
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received SIGTERM, shutting down gracefully...');
  
  // Stop bidding payment monitoring
  try {
    const paymentIntegration = require('./services/bidding/payment-integration');
    paymentIntegration.stopMonitoring();
    console.log('🛑 Bidding payment monitoring stopped');
  } catch (error) {
    console.error('Error stopping payment monitoring:', error);
  }

  // Run cleanup
  try {
    const biddingEnforcement = require('./services/bidding/enforcement');
    const biddingState = require('./services/bidding/state');
    biddingEnforcement.cleanup();
    biddingState.cleanup();
    console.log('🧹 Bidding system cleanup completed');
  } catch (error) {
    console.error('Error during bidding cleanup:', error);
  }
  
  if (client) {
    await client.destroy();
  }
  
  console.log('✅ Bot shut down successfully');
  process.exit(0);
});

// EMERGENCY FIX: Helper methods for button handling
client.sendButtonError = async function(interaction, wasDeferred, errorMsg) {
  try {
    const content = `❌ Button Error: ${errorMsg}. Please try again or contact staff.`;
    
    if (wasDeferred && interaction.deferred) {
      await interaction.editReply({ content });
    } else if (!interaction.replied) {
      await interaction.reply({ content, ephemeral: true });
    }
  } catch (err) {
    console.error('Failed to send button error:', err);
  }
};

client.handleCancelPayment = async function(interaction, wasDeferred) {
  try {
    const content = '❌ Payment cancelled by user.';
    
    if (wasDeferred && interaction.deferred) {
      await interaction.editReply({ content, components: [] });
    } else if (!interaction.replied) {
      await interaction.reply({ content, ephemeral: true });
    }
  } catch (err) {
    console.error('Failed to handle cancel payment:', err);
  }
};

/**
 * Handle commissioner approval buttons
 */
async function handleCommissionerApproval(interaction, deferred) {
  try {
    const { PaymentApprovalService } = require('./services/payment-approval');
    const approvalService = new PaymentApprovalService();
    const teamService = require('./services/teams');
    
    const customId = interaction.customId;
    const commissionerId = interaction.user.id;
    const commissionerName = interaction.user.displayName || interaction.user.username;
    
    // Parse approval ID
    let approvalId, action;
    if (customId.startsWith('approve_payment_')) {
      approvalId = customId.replace('approve_payment_', '');
      action = 'approved';
    } else if (customId.startsWith('reject_payment_')) {
      approvalId = customId.replace('reject_payment_', '');
      action = 'rejected';
    } else if (customId.startsWith('need_info_')) {
      approvalId = customId.replace('need_info_', '');
      action = 'needs_info';
    }

    console.log(`💳 Commissioner ${action} payment: ${approvalId} by ${commissionerName}`);

    const result = await approvalService.handleApproval(approvalId, action, commissionerId, commissionerName);
    
    if (!result.success) {
      const errorMsg = deferred ? 
        await interaction.editReply({ content: `❌ ${result.error}`, ephemeral: true }) :
        await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
      return;
    }

    const approval = result.approval;
    const isTeamClaim = approval.itemType === 'team_claim';
    
    // Create response embed
    let responseEmbed;
    if (action === 'approved') {
      responseEmbed = new EmbedBuilder()
        .setTitle('✅ Payment Approved!')
        .setDescription(`Payment for **${approval.itemLabel}** has been approved`)
        .setColor(0x00ff00)
        .addFields(
          { name: '👤 Player', value: `<@${approval.userId}>`, inline: true },
          { name: '💰 Amount', value: `$${approval.amount.toFixed(2)}`, inline: true },
          { name: '🔍 Approved By', value: commissionerName, inline: true }
        )
        .setTimestamp();

      // Handle team claim auto-assignment
      if (isTeamClaim && approval.teamId) {
        try {
          const guild = interaction.guild;
          const claimResult = await teamService.claimTeam(approval.userId, approval.teamId, guild);
          if (claimResult.success) {
            responseEmbed.addFields({ name: '🏈 Team Assignment', value: `${approval.teamId} role assigned automatically`, inline: false });
          } else {
            responseEmbed.addFields({ name: '⚠️ Team Assignment Failed', value: claimResult.error, inline: false });
          }
        } catch (teamError) {
          console.error('Error assigning team after approval:', teamError);
          responseEmbed.addFields({ name: '⚠️ Team Assignment Error', value: 'Manual assignment may be required', inline: false });
        }
      } else if (!isTeamClaim) {
        responseEmbed.addFields({ name: '🎮 Status', value: 'Added to pending upgrades queue', inline: false });
      }

    } else if (action === 'rejected') {
      responseEmbed = new EmbedBuilder()
        .setTitle('❌ Payment Rejected')
        .setDescription(`Payment for **${approval.itemLabel}** has been rejected`)
        .setColor(0xff0000)
        .addFields(
          { name: '👤 Player', value: `<@${approval.userId}>`, inline: true },
          { name: '💰 Amount', value: `$${approval.amount.toFixed(2)}`, inline: true },
          { name: '🔍 Rejected By', value: commissionerName, inline: true }
        )
        .setTimestamp();

    } else {
      responseEmbed = new EmbedBuilder()
        .setTitle('🔍 More Information Needed')
        .setDescription(`Payment for **${approval.itemLabel}** needs clarification`)
        .setColor(0xffaa00)
        .addFields(
          { name: '👤 Player', value: `<@${approval.userId}>`, inline: true },
          { name: '💰 Amount', value: `$${approval.amount.toFixed(2)}`, inline: true },
          { name: '🔍 Requested By', value: commissionerName, inline: true }
        )
        .setTimestamp();
    }

    // Update the original message
    if (deferred) {
      await interaction.editReply({ embeds: [responseEmbed], components: [] });
    } else {
      await interaction.update({ embeds: [responseEmbed], components: [] });
    }

    console.log(`✅ Commissioner approval processed: ${approvalId} - ${action}`);

  } catch (error) {
    console.error('Error handling commissioner approval:', error);
    const errorMsg = deferred ? 
      await interaction.editReply({ content: '❌ An error occurred processing the approval.', ephemeral: true }) :
      await interaction.reply({ content: '❌ An error occurred processing the approval.', ephemeral: true });
  }
}

// Auto-deploy commands when bot starts
async function deployCommands() {
  if (!config.env.DISCORD_TOKEN || config.env.DISCORD_TOKEN === 'YOUR_BOT_TOKEN_HERE') {
    console.log('⚠️  Discord token not configured - skipping command deployment');
    return;
  }

  try {
    const { CommandDeployer } = require('./scripts/deploy-commands-robust');
    const deployer = new CommandDeployer();
    
    console.log('🔄 Auto-deploying commands...');
    const result = await deployer.deploy({ fallback: true });
    
    if (result.success) {
      console.log(`✅ Commands deployed successfully: ${result.count} commands`);
    } else {
      console.log('⚠️  Command deployment failed - bot will still start but commands may not update');
    }
  } catch (error) {
    console.log('⚠️  Auto-deployment error:', error.message);
  }
}

// Deploy commands and login
deployCommands().then(() => {
  console.log('🤖 Starting Discord bot...');
  client.login(config.env.DISCORD_TOKEN);
}).catch(error => {
  console.error('Failed to deploy commands:', error);
  console.log('🤖 Starting bot without command deployment...');
  client.login(config.env.DISCORD_TOKEN);
});

module.exports = client;