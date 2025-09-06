require('dotenv').config();
const { Client, GatewayIntentBits, Collection, Events, ActivityType } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { initializeStorage } = require('./services/storage');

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
    GatewayIntentBits.GuildMessageReactions
  ]
});

// Initialize commands collection
client.commands = new Collection();

// Load commands
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  const command = require(filePath);
  
  if ('data' in command && 'execute' in command) {
    client.commands.set(command.data.name, command);
    console.log(`Loaded command: ${command.data.name}`);
  } else {
    console.warn(`Command at ${filePath} is missing required "data" or "execute" property.`);
  }
}

// Event handlers
client.once(Events.ClientReady, async (readyClient) => {
  console.log(`✅ Bot ready! Logged in as ${readyClient.user.tag}`);
  console.log(`📊 Test Mode: ${config.isTestMode() ? 'ENABLED' : 'DISABLED'}`);
  
  // Initialize storage
  initializeStorage();
  console.log('💾 Storage initialized');
  
  // Set bot status
  await client.user.setActivity('Madden Franchise League', { type: ActivityType.Watching });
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
    try {
      console.log(`Button interaction: ${interaction.customId} for user: ${interaction.user.tag}`);
      
      // Route button interactions to appropriate command handlers
      if (interaction.customId.startsWith('team_')) {
        const teamCommand = client.commands.get('team');
        if (teamCommand && teamCommand.handleButton) {
          await teamCommand.handleButton(interaction);
        } else {
          throw new Error('Team button handler not found');
        }
      } else if (interaction.customId.startsWith('shop_')) {
        const shopCommand = client.commands.get('shop');
        if (shopCommand && shopCommand.handleButtonInteraction) {
          await shopCommand.handleButtonInteraction(interaction);
        } else {
          throw new Error('Shop button handler not found');
        }
      } else if (interaction.customId.startsWith('devshop_')) {
        const adminCommand = client.commands.get('admin');
        if (adminCommand && adminCommand.handleDevShopButton) {
          await adminCommand.handleDevShopButton(interaction);
        } else {
          throw new Error('DevShop button handler not found');
        }
      } else {
        // Generic button handler - defer immediately
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: 'Button interaction received but no handler found.',
            flags: 64 // EPHEMERAL flag
          });
        }
      }
    } catch (error) {
      console.error(`Error handling button interaction ${interaction.customId}:`, error);
      
      // Safe error response handling
      try {
        const errorMessage = {
          content: 'There was an error while processing this interaction!',
          flags: 64 // EPHEMERAL flag
        };

        if (interaction.replied) {
          console.error('Cannot send button error message - interaction already replied');
        } else if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else {
          await interaction.reply(errorMessage);
        }
      } catch (errorResponseError) {
        console.error('Failed to send button error message to user:', errorResponseError);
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
        await interaction.respond([]);
      } catch (responseError) {
        console.error('Failed to send empty autocomplete response:', responseError);
      }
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
  
  if (client) {
    await client.destroy();
  }
  
  console.log('✅ Bot shut down successfully');
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received SIGTERM, shutting down gracefully...');
  
  if (client) {
    await client.destroy();
  }
  
  console.log('✅ Bot shut down successfully');
  process.exit(0);
});

// Login
client.login(config.env.DISCORD_TOKEN);

module.exports = client;