/**
 * Robust Discord Command Deployment System
 * Handles all common deployment issues with fallbacks
 */

// Clear cache to force fresh .env loading
Object.keys(require.cache).forEach(key => {
  if (key.includes('dotenv') || key.includes('.env')) {
    delete require.cache[key];
  }
});

const { REST, Routes } = require('discord.js');
const { readdirSync } = require('fs');
const path = require('path');
require('dotenv').config();

class CommandDeployer {
  constructor() {
    this.commands = [];
    this.rest = null;
    this.applicationId = process.env.APPLICATION_ID || process.env.CLIENT_ID;
    this.guildId = process.env.GUILD_ID;
    this.token = process.env.DISCORD_TOKEN;
  }

  async loadCommands() {
    console.log('📂 Loading commands...');
    
    const commandsPath = path.join(__dirname, '..', 'commands');
    const commandFiles = readdirSync(commandsPath).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
      const filePath = path.join(commandsPath, file);
      try {
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
          this.commands.push(command.data.toJSON());
          console.log(`✅ Loaded: ${command.data.name}`);
        } else {
          console.log(`⚠️  Skipped ${file}: Missing data or execute property`);
        }
      } catch (error) {
        console.log(`❌ Failed to load ${file}:`, error.message);
      }
    }

    console.log(`\n📊 Total commands loaded: ${this.commands.length}\n`);
    return this.commands.length > 0;
  }

  validateConfig() {
    console.log('🔍 Validating configuration...');
    
    const issues = [];
    
    if (!this.token) {
      issues.push('DISCORD_TOKEN is missing');
    } else if (this.token.length < 50) {
      issues.push('DISCORD_TOKEN appears to be invalid (too short)');
    }
    
    if (!this.applicationId) {
      issues.push('APPLICATION_ID is missing');
    } else if (!/^\d{17,19}$/.test(this.applicationId)) {
      issues.push('APPLICATION_ID should be 17-19 digits');
    }
    
    if (!this.guildId) {
      issues.push('GUILD_ID is missing');
    } else if (!/^\d{17,19}$/.test(this.guildId)) {
      issues.push('GUILD_ID should be 17-19 digits');
    }
    
    if (issues.length > 0) {
      console.log('❌ Configuration issues found:');
      issues.forEach(issue => console.log(`   • ${issue}`));
      console.log('\n🛠️  Fix these in your .env file and try again.');
      return false;
    }
    
    console.log('✅ Configuration validated\n');
    return true;
  }

  async deployToGuild() {
    console.log(`🎯 Deploying ${this.commands.length} commands to guild ${this.guildId}...`);
    
    try {
      const data = await this.rest.put(
        Routes.applicationGuildCommands(this.applicationId, this.guildId),
        { body: this.commands }
      );
      
      console.log(`✅ Successfully deployed ${data.length} commands to guild`);
      return { success: true, count: data.length };
      
    } catch (error) {
      console.log('❌ Guild deployment failed:', error.message);
      
      if (error.code === 50001) {
        console.log('💡 This is a permissions error. Make sure your bot has been invited to the server with applications.commands scope.');
      } else if (error.code === 401) {
        console.log('💡 This is an authentication error. Your Discord token may be expired or invalid.');
      }
      
      return { success: false, error };
    }
  }

  async deployGlobally() {
    console.log(`🌍 Deploying ${this.commands.length} commands globally...`);
    
    try {
      const data = await this.rest.put(
        Routes.applicationCommands(this.applicationId),
        { body: this.commands }
      );
      
      console.log(`✅ Successfully deployed ${data.length} commands globally`);
      console.log('⏱️  Global commands may take up to 1 hour to propagate');
      return { success: true, count: data.length };
      
    } catch (error) {
      console.log('❌ Global deployment failed:', error.message);
      return { success: false, error };
    }
  }

  async clearCommands(scope = 'guild') {
    console.log(`🗑️  Clearing ${scope} commands...`);
    
    try {
      const route = scope === 'guild' 
        ? Routes.applicationGuildCommands(this.applicationId, this.guildId)
        : Routes.applicationCommands(this.applicationId);
        
      await this.rest.put(route, { body: [] });
      console.log(`✅ Cleared ${scope} commands`);
      return true;
      
    } catch (error) {
      console.log(`❌ Failed to clear ${scope} commands:`, error.message);
      return false;
    }
  }

  async deploy(options = {}) {
    const { clear = false, global = false, fallback = true } = options;
    
    console.log('🚀 Starting command deployment...\n');
    
    // Validate configuration
    if (!this.validateConfig()) {
      return { success: false, error: 'Invalid configuration' };
    }
    
    // Initialize REST client
    this.rest = new REST({ version: '10' }).setToken(this.token);
    
    // Load commands
    if (!await this.loadCommands()) {
      return { success: false, error: 'No commands loaded' };
    }
    
    // Clear commands if requested
    if (clear) {
      await this.clearCommands(global ? 'global' : 'guild');
      if (global) await this.clearCommands('guild'); // Clear both if going global
    }
    
    let result;
    
    if (global) {
      // Deploy globally
      result = await this.deployGlobally();
    } else {
      // Deploy to guild first
      result = await this.deployToGuild();
      
      // Fallback to global if guild fails and fallback is enabled
      if (!result.success && fallback) {
        console.log('\n🔄 Guild deployment failed, trying global deployment...\n');
        result = await this.deployGlobally();
      }
    }
    
    return result;
  }
}

// Main function
async function main() {
  const args = process.argv.slice(2);
  const options = {
    clear: args.includes('--clear'),
    global: args.includes('--global'),
    fallback: !args.includes('--no-fallback')
  };
  
  console.log('🎯 Discord Command Deployment System\n');
  
  if (args.includes('--help')) {
    console.log('Usage: node deploy-commands-robust.js [options]\n');
    console.log('Options:');
    console.log('  --clear       Clear existing commands before deploying');
    console.log('  --global      Deploy globally instead of to guild');
    console.log('  --no-fallback Disable fallback to global if guild fails');
    console.log('  --help        Show this help message');
    return;
  }
  
  const deployer = new CommandDeployer();
  const result = await deployer.deploy(options);
  
  if (result.success) {
    console.log(`\n🎉 Deployment successful! ${result.count} commands deployed.`);
    console.log('\n🔄 You can now restart your bot or wait for Discord to update.');
  } else {
    console.log('\n💥 Deployment failed.');
    console.log('🛠️  Try running the setup wizard: npm run setup');
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { CommandDeployer };