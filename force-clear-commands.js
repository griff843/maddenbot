/**
 * Force Clear Commands - More aggressive approach
 * Clears both guild and global commands, then re-registers clean ones
 */

require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');

const rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);

(async () => {
  try {
    const clientId = Buffer.from(config.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
    
    console.log('🗑️  Step 1: Clearing ALL commands...');
    
    // Clear guild commands
    await rest.put(Routes.applicationGuildCommands(clientId, config.env.GUILD_ID), { body: [] });
    console.log('✅ Guild commands cleared');
    
    // Clear global commands 
    await rest.put(Routes.applicationCommands(clientId), { body: [] });
    console.log('✅ Global commands cleared');
    
    // Wait a moment
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    console.log('\n📂 Step 2: Loading current commands...');
    
    // Load only current commands
    const commands = [];
    const commandsPath = path.join(__dirname, 'commands');
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
      const filePath = path.join(commandsPath, file);
      const command = require(filePath);
      
      if ('data' in command && 'execute' in command) {
        commands.push(command.data.toJSON());
        console.log(`✅ Loaded: /${command.data.name}`);
      }
    }
    
    console.log(`\n🚀 Step 3: Deploying ${commands.length} clean commands...`);
    
    // Deploy clean commands
    const data = await rest.put(
      Routes.applicationGuildCommands(clientId, config.env.GUILD_ID),
      { body: commands }
    );

    console.log(`\n🎉 SUCCESS! Deployed ${data.length} commands:`);
    data.forEach(cmd => {
      console.log(`   • /${cmd.name} - ${cmd.description}`);
    });
    
    console.log('\n💡 Commands should refresh in Discord within a few minutes.');
    console.log('💡 If they don\'t refresh, try:');
    console.log('   1. Restart Discord client');
    console.log('   2. Leave and rejoin the server');
    console.log('   3. Wait up to 1 hour for cache to clear');

  } catch (error) {
    console.error('\n❌ Error:', error);
    
    if (error.code === 50001) {
      console.log('\n🔧 Bot needs proper permissions:');
      console.log('1. Go to Discord Developer Portal');
      console.log('2. Your bot application → OAuth2 → URL Generator');  
      console.log('3. Select: bot + applications.commands');
      console.log('4. Select: Administrator permission');
      console.log('5. Reinvite bot with the new URL');
    }
  }
})();

// Also clean up temp files
setTimeout(() => {
  try {
    if (fs.existsSync('./debug-teams.js')) fs.unlinkSync('./debug-teams.js');
    if (fs.existsSync('./clear-commands.js')) fs.unlinkSync('./clear-commands.js');
  } catch (e) {}
}, 5000);