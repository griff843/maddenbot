/**
 * Deploy new game commands to Discord
 * This registers the /claim-24hr and /set-window commands
 */

require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const commands = [];

// Load game commands specifically
const gameCommandsPath = path.join(__dirname, '../commands/game');

try {
    const commandFiles = fs.readdirSync(gameCommandsPath).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
        const filePath = path.join(gameCommandsPath, file);
        const command = require(filePath);
        
        if ('data' in command && 'execute' in command) {
            commands.push(command.data.toJSON());
            console.log(`✅ Loaded command: ${command.data.name}`);
        } else {
            console.warn(`⚠️ Command at ${filePath} is missing required "data" or "execute" property.`);
        }
    }
} catch (error) {
    console.error('❌ Error loading game commands:', error);
    process.exit(1);
}

// Create REST instance and deploy
const rest = new REST().setToken(config.env.DISCORD_TOKEN);

async function deployCommands() {
    try {
        console.log(`🚀 Started refreshing ${commands.length} game application (/) commands.`);

        const data = await rest.put(
            Routes.applicationGuildCommands(config.env.APPLICATION_ID, config.env.GUILD_ID),
            { body: commands },
        );

        console.log(`✅ Successfully reloaded ${data.length} game application (/) commands.`);
        
        // Log deployed commands
        console.log('\n📋 Deployed commands:');
        data.forEach(cmd => {
            console.log(`  • /${cmd.name}: ${cmd.description}`);
        });
        
    } catch (error) {
        console.error('❌ Error deploying commands:', error);
        
        if (error.code === 50001) {
            console.error('💡 This error usually means the bot lacks permissions or APPLICATION_ID/GUILD_ID are incorrect.');
        } else if (error.code === 0) {
            console.error('💡 Check your DISCORD_TOKEN - it may be invalid or expired.');
        }
    }
}

// Run deployment
console.log('🎯 Deploying Scheduling Enforcement Commands...\n');
deployCommands();