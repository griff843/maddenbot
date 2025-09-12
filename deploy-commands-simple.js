/**
 * Simple command deployment script
 */

require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');

const commands = [];
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

// Load commands
for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  try {
    const command = require(filePath);
    if ('data' in command && 'execute' in command) {
      commands.push(command.data.toJSON());
      console.log(`✅ Loaded: /${command.data.name}`);
    } else {
      console.log(`⚠️ Skipped: ${file} (missing data or execute)`);
    }
  } catch (error) {
    console.error(`❌ Error loading ${file}:`, error.message);
  }
}

const rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log(`\n🚀 Started refreshing ${commands.length} application (/) commands.`);
    
    // Get client ID from token
    const clientId = Buffer.from(config.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
    
    console.log(`Client ID: ${clientId}`);
    console.log(`Guild ID: ${config.env.GUILD_ID}`);
    
    // Deploy commands
    const data = await rest.put(
      Routes.applicationGuildCommands(clientId, config.env.GUILD_ID),
      { body: commands },
    );

    console.log(`\n✅ Successfully reloaded ${data.length} application (/) commands.`);
    
    // List deployed commands
    console.log('\n📋 Deployed commands:');
    data.forEach(cmd => {
      console.log(`   • /${cmd.name} - ${cmd.description || 'No description'}`);
    });
    
  } catch (error) {
    console.error('\n❌ Error deploying commands:', error);
    
    if (error.code === 50001) {
      console.log('\n🔧 Permission Error - Check:');
      console.log('1. Bot has "Administrator" permission in Discord server');
      console.log('2. Bot was invited with "applications.commands" scope');
      console.log('3. Bot is still in the server');
    } else if (error.code === 10004) {
      console.log('\n🔧 Guild not found - Check GUILD_ID in .env');
    } else if (error.code === 50013) {
      console.log('\n🔧 Missing permissions in guild');
    }
  }
})();