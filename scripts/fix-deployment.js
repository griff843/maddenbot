/**
 * Fixed Discord Command Deployment Script
 * 
 * Addresses the Error 50001 "Missing Access" issue by:
 * 1. Using correct Application ID (not extracted from token)
 * 2. Better error handling and diagnostics
 * 3. Alternative deployment methods
 * 4. Permission verification
 */

require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config');

class CommandDeployer {
  constructor() {
    this.commands = [];
    this.rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);
  }

  /**
   * Load all commands from the commands directory
   */
  loadCommands() {
    const commandsPath = path.join(__dirname, '../commands');
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

    console.log('📂 Loading commands...');

    for (const file of commandFiles) {
      const filePath = path.join(commandsPath, file);
      try {
        const command = require(filePath);
        
        if ('data' in command && 'execute' in command) {
          this.commands.push(command.data.toJSON());
          console.log(`✅ Loaded: ${command.data.name}`);
        } else {
          console.warn(`⚠️  Command at ${filePath} is missing required "data" or "execute" property.`);
        }
      } catch (error) {
        console.error(`❌ Failed to load command from ${filePath}:`, error.message);
      }
    }

    console.log(`\n📊 Total commands loaded: ${this.commands.length}`);
    return this.commands.length > 0;
  }

  /**
   * Get the correct Application ID
   */
  async getApplicationId() {
    try {
      // Method 1: Use environment variable if set
      if (process.env.APPLICATION_ID) {
        console.log('🔍 Using APPLICATION_ID from environment');
        return process.env.APPLICATION_ID;
      }

      // Method 2: Get from Discord API using the bot token
      console.log('🔍 Fetching Application ID from Discord API...');
      const application = await this.rest.get(Routes.oauth2CurrentApplication());
      console.log(`✅ Retrieved Application ID: ${application.id}`);
      return application.id;

    } catch (error) {
      console.error('❌ Failed to get Application ID:', error.message);
      
      // Method 3: Extract from token (fallback, but problematic)
      console.log('⚠️  Falling back to token extraction method...');
      try {
        const clientId = Buffer.from(config.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
        console.log(`⚠️  Extracted from token: ${clientId}`);
        return clientId;
      } catch (extractError) {
        console.error('❌ Token extraction also failed:', extractError.message);
        throw new Error('Could not determine Application ID');
      }
    }
  }

  /**
   * Test bot permissions before deployment
   */
  async testPermissions(applicationId) {
    try {
      console.log('\n🔐 Testing bot permissions...');
      
      // Try to get current guild commands
      const existingCommands = await this.rest.get(
        Routes.applicationGuildCommands(applicationId, config.env.GUILD_ID)
      );
      
      console.log(`✅ Successfully accessed guild commands. Found ${existingCommands.length} existing commands.`);
      return true;
      
    } catch (error) {
      console.error('❌ Permission test failed:', error.message);
      
      if (error.code === 50001) {
        console.error('\n💡 ERROR 50001 "Missing Access" detected!');
        console.error('🔧 Possible causes:');
        console.error('   • Bot not invited with applications.commands scope');
        console.error('   • Incorrect Application ID');
        console.error('   • Bot lacks permission to manage slash commands');
        console.error('   • Guild ID is incorrect');
      }
      
      return false;
    }
  }

  /**
   * Deploy commands with comprehensive error handling
   */
  async deployCommands() {
    try {
      if (!this.loadCommands()) {
        throw new Error('No commands were loaded successfully');
      }

      const applicationId = await this.getApplicationId();
      console.log(`\n🎯 Using Application ID: ${applicationId}`);
      console.log(`🎯 Target Guild ID: ${config.env.GUILD_ID}`);
      console.log(`🔧 Test Mode: ${config.isTestMode() ? 'ENABLED' : 'DISABLED'}`);

      // Test permissions first
      const hasPermissions = await this.testPermissions(applicationId);
      if (!hasPermissions) {
        console.log('\n🛠️  Attempting alternative deployment methods...');
        return await this.tryAlternativeDeployment(applicationId);
      }

      console.log(`\n🚀 Deploying ${this.commands.length} commands...`);

      // Deploy to guild
      const data = await this.rest.put(
        Routes.applicationGuildCommands(applicationId, config.env.GUILD_ID),
        { body: this.commands }
      );

      console.log(`\n✅ Successfully deployed ${data.length} commands!`);
      
      // List deployed commands
      console.log('\n📋 Deployed commands:');
      data.forEach(cmd => {
        console.log(`   • /${cmd.name} - ${cmd.description}`);
      });

      return { success: true, count: data.length };

    } catch (error) {
      console.error('\n❌ Deployment failed:', error.message);
      
      if (error.code === 50001) {
        console.log('\n🔧 Error 50001 Troubleshooting:');
        await this.provideTroubleshootingSteps();
      } else if (error.code === 0) {
        console.error('💡 Invalid token detected. Please check your DISCORD_TOKEN.');
      } else {
        console.error('💡 Unexpected error. Please check your configuration.');
      }
      
      return { success: false, error: error.message };
    }
  }

  /**
   * Try alternative deployment methods
   */
  async tryAlternativeDeployment(applicationId) {
    console.log('\n🔄 Trying alternative deployment methods...');
    
    try {
      // Method 1: Try global commands (less preferred but might work)
      console.log('📡 Attempting global command deployment...');
      
      const globalData = await this.rest.put(
        Routes.applicationCommands(applicationId),
        { body: this.commands }
      );

      console.log(`⚠️  Global deployment successful! ${globalData.length} commands deployed.`);
      console.log('🕐 Note: Global commands take up to 1 hour to appear in servers.');
      
      return { success: true, count: globalData.length, method: 'global' };
      
    } catch (globalError) {
      console.error('❌ Global deployment also failed:', globalError.message);
      
      // Method 2: Try individual command deployment
      console.log('🔄 Attempting individual command deployment...');
      return await this.tryIndividualDeployment(applicationId);
    }
  }

  /**
   * Try deploying commands individually
   */
  async tryIndividualDeployment(applicationId) {
    const results = [];
    
    for (const command of this.commands) {
      try {
        const result = await this.rest.post(
          Routes.applicationGuildCommands(applicationId, config.env.GUILD_ID),
          { body: command }
        );
        
        console.log(`✅ Individually deployed: ${command.name}`);
        results.push({ name: command.name, success: true });
        
      } catch (error) {
        console.error(`❌ Failed to deploy ${command.name}:`, error.message);
        results.push({ name: command.name, success: false, error: error.message });
      }
    }
    
    const successCount = results.filter(r => r.success).length;
    console.log(`\n📊 Individual deployment results: ${successCount}/${this.commands.length} successful`);
    
    return { 
      success: successCount > 0, 
      count: successCount, 
      method: 'individual',
      results 
    };
  }

  /**
   * Provide troubleshooting steps for Error 50001
   */
  async provideTroubleshootingSteps() {
    console.log('\n🔧 TROUBLESHOOTING STEPS FOR ERROR 50001:');
    console.log('═'.repeat(60));
    
    console.log('\n1️⃣  CHECK BOT INVITATION URL:');
    console.log('   The bot must be invited with the correct scopes:');
    console.log('   • bot');
    console.log('   • applications.commands');
    console.log('');
    console.log('   ✅ Correct invitation URL format:');
    const appId = await this.getApplicationId().catch(() => 'YOUR_APPLICATION_ID');
    console.log(`   https://discord.com/api/oauth2/authorize?client_id=${appId}&permissions=2048&scope=bot%20applications.commands`);
    
    console.log('\n2️⃣  VERIFY APPLICATION ID:');
    console.log(`   Current Application ID: ${appId}`);
    console.log('   • Go to https://discord.com/developers/applications');
    console.log('   • Select your bot application');
    console.log('   • Copy the Application ID from the General Information page');
    console.log('   • Add APPLICATION_ID=your_id to your .env file');
    
    console.log('\n3️⃣  CHECK GUILD ID:');
    console.log(`   Current Guild ID: ${config.env.GUILD_ID}`);
    console.log('   • Make sure this is the correct server ID');
    console.log('   • Enable Developer Mode in Discord');
    console.log('   • Right-click your server → Copy ID');
    
    console.log('\n4️⃣  VERIFY BOT PERMISSIONS:');
    console.log('   In your Discord server, check that the bot has:');
    console.log('   • Manage slash commands permission');
    console.log('   • Bot role is not below other roles that might restrict it');
    
    console.log('\n5️⃣  RE-INVITE THE BOT:');
    console.log('   If the above doesn\'t work:');
    console.log('   • Kick the bot from the server');
    console.log('   • Re-invite using the correct URL from step 1');
    console.log('   • Make sure to grant all requested permissions');
    
    console.log('\n' + '═'.repeat(60));
  }

  /**
   * Validate environment configuration
   */
  validateConfig() {
    const issues = [];
    
    if (!config.env.DISCORD_TOKEN) {
      issues.push('DISCORD_TOKEN is missing');
    } else if (!config.env.DISCORD_TOKEN.includes('.')) {
      issues.push('DISCORD_TOKEN appears to be invalid (no dots found)');
    }
    
    if (!config.env.GUILD_ID) {
      issues.push('GUILD_ID is missing');
    } else if (!/^\d+$/.test(config.env.GUILD_ID)) {
      issues.push('GUILD_ID should be a numeric string');
    }
    
    if (issues.length > 0) {
      console.error('\n❌ Configuration Issues:');
      issues.forEach(issue => console.error(`   • ${issue}`));
      return false;
    }
    
    console.log('✅ Configuration validation passed');
    return true;
  }
}

// Main execution
async function main() {
  console.log('🚀 Fixed Discord Command Deployment Starting...\n');
  
  const deployer = new CommandDeployer();
  
  // Validate configuration
  if (!deployer.validateConfig()) {
    console.error('\n❌ Please fix configuration issues before proceeding.');
    process.exit(1);
  }
  
  // Deploy commands
  const result = await deployer.deployCommands();
  
  if (result.success) {
    console.log('\n🎉 Deployment completed successfully!');
    console.log('\n💡 Next steps:');
    console.log('   • Commands should appear in Discord immediately (guild commands)');
    console.log('   • Start your bot with: npm start');
    console.log('   • Test the commands in your Discord server');
    
    if (config.isTestMode()) {
      console.log('\n⚠️  TEST MODE is enabled - some features may be limited');
    }
  } else {
    console.log('\n❌ Deployment failed. Please follow the troubleshooting steps above.');
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Unexpected error:', error);
    process.exit(1);
  });
}

module.exports = CommandDeployer;