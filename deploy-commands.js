require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');

// Validate configuration
try {
  config.validateRequired();
} catch (error) {
  console.error('Configuration error:', error.message);
  process.exit(1);
}

const commands = [];

// Load command data
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

console.log('📂 Loading commands...');

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  const command = require(filePath);
  
  if ('data' in command && 'execute' in command) {
    commands.push(command.data.toJSON());
    console.log(`✅ Loaded: ${command.data.name}`);
  } else {
    console.warn(`⚠️  Command at ${filePath} is missing required "data" or "execute" property.`);
  }
}

// Construct and prepare REST module
const rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);

// Deploy commands
(async () => {
  try {
    console.log(`\n🚀 Started refreshing ${commands.length} application (/) commands.`);
    console.log(`🎯 Target Guild ID: ${config.env.GUILD_ID}`);
    console.log(`🔧 Test Mode: ${config.isTestMode() ? 'ENABLED' : 'DISABLED'}`);

    // Extract client ID from token (first part before first dot)
    const clientId = Buffer.from(config.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
    
    // Deploy to specific guild for development
    const data = await rest.put(
      Routes.applicationGuildCommands(clientId, config.env.GUILD_ID),
      { body: commands }
    );

    console.log(`\n✅ Successfully reloaded ${data.length} application (/) commands.`);
    
    // List deployed commands
    console.log('\n📋 Deployed commands:');
    data.forEach(cmd => {
      console.log(`   • /${cmd.name} - ${cmd.description}`);
    });

    console.log('\n🎉 Command deployment complete!');
    console.log('\n💡 Usage:');
    console.log('   • Use the commands in your Discord server');
    console.log('   • Start the bot with: npm start');
    console.log('   • For development: npm run dev');
    
    if (config.isTestMode()) {
      console.log('\n⚠️  TEST MODE is enabled - some features will be limited');
    }

  } catch (error) {
    console.error('\n❌ Error deploying commands:', error);
    process.exit(1);
  }
})();

