/**
 * Universal Discord Command Deployment Script
 * 
 * This script handles deployment of all bot commands with comprehensive error handling
 * and automatic fixes for common issues like 401 Unauthorized and missing APPLICATION_ID.
 */

require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config');

class UniversalCommandDeployer {
  constructor() {
    this.commands = [];
    this.rest = null;
    this.applicationId = null;
  }

  /**
   * Initialize the REST client and validate configuration
   */
  async initialize() {
    try {
      console.log('🔧 Initializing command deployer...');
      
      // Validate basic configuration
      if (!config.env.DISCORD_TOKEN) {
        throw new Error('DISCORD_TOKEN is missing from environment variables');
      }
      
      if (!config.env.GUILD_ID) {
        throw new Error('GUILD_ID is missing from environment variables');
      }

      // Initialize REST client
      this.rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);
      
      // Get APPLICATION_ID
      this.applicationId = await this.getApplicationId();
      
      console.log(`✅ Using Application ID: ${this.applicationId}`);
      console.log(`✅ Target Guild ID: ${config.env.GUILD_ID}`);
      
      return true;
    } catch (error) {
      console.error('❌ Initialization failed:', error.message);
      return false;
    }
  }

  /**
   * Get APPLICATION_ID with fallback methods
   */
  async getApplicationId() {
    // Method 1: Use environment variable if available
    if (config.env.APPLICATION_ID) {
      console.log('🔍 Using APPLICATION_ID from environment');
      return config.env.APPLICATION_ID;
    }

    // Method 2: Extract from token
    try {
      console.log('🔍 Extracting Application ID from token...');
      const tokenParts = config.env.DISCORD_TOKEN.split('.');
      if (tokenParts.length >= 1) {
        const applicationId = Buffer.from(tokenParts[0], 'base64').toString();
        console.log(`✅ Extracted Application ID: ${applicationId}`);
        return applicationId;
      }
    } catch (extractError) {
      console.warn('⚠️ Token extraction failed:', extractError.message);
    }

    // Method 3: Try to get from Discord API
    try {
      console.log('🔍 Fetching Application ID from Discord API...');
      const application = await this.rest.get(Routes.oauth2CurrentApplication());
      console.log(`✅ Retrieved Application ID from API: ${application.id}`);
      return application.id;
    } catch (apiError) {
      console.warn('⚠️ API fetch failed:', apiError.message);
    }

    throw new Error('Could not determine Application ID - please add APPLICATION_ID to your .env file');
  }

  /**
   * Load all commands from the commands directory
   */
  loadCommands() {
    console.log('📂 Loading commands...');
    
    const commandsPath = path.join(__dirname, '../commands');
    const loadedCommands = new Set(); // Prevent duplicates
    
    try {
      this.loadCommandsRecursively(commandsPath, loadedCommands);
      console.log(`📊 Total commands loaded: ${this.commands.length}`);
      return this.commands.length > 0;
    } catch (error) {
      console.error('❌ Failed to load commands:', error.message);
      return false;
    }
  }

  /**
   * Recursively load commands from directories
   */
  loadCommandsRecursively(dirPath, loadedCommands) {
    const items = fs.readdirSync(dirPath);
    
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stat = fs.statSync(itemPath);
      
      if (stat.isDirectory()) {
        // Skip node_modules and hidden directories
        if (!item.startsWith('.') && item !== 'node_modules') {
          this.loadCommandsRecursively(itemPath, loadedCommands);
        }
      } else if (item.endsWith('.js')) {
        try {
          const command = require(itemPath);
          
          if ('data' in command && 'execute' in command) {
            const commandName = command.data.name;
            
            // Check for duplicates
            if (loadedCommands.has(commandName)) {
              console.warn(`⚠️ Duplicate command skipped: ${commandName} from ${path.relative(__dirname, itemPath)}`);
              continue;
            }
            
            this.commands.push(command.data.toJSON());
            loadedCommands.add(commandName);
            console.log(`✅ Loaded: ${commandName}`);
          } else {
            console.warn(`⚠️ Invalid command file: ${path.relative(__dirname, itemPath)} (missing data or execute)`);
          }
        } catch (error) {
          console.error(`❌ Failed to load ${item}:`, error.message);
        }
      }
    }
  }

  /**
   * Test bot permissions before deployment
   */
  async testPermissions() {
    try {
      console.log('🔐 Testing bot permissions...');
      
      const existingCommands = await this.rest.get(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID)
      );
      
      console.log(`✅ Permission test passed. Found ${existingCommands.length} existing commands.`);
      return true;
    } catch (error) {
      console.error('❌ Permission test failed:', error.message);
      
      if (error.code === 50001) {
        console.error('\n💡 Error 50001 "Missing Access" - Bot needs proper permissions');
        this.showTroubleshootingSteps();
      } else if (error.code === 0 || error.code === 401) {
        console.error('💡 Authentication error - Check your DISCORD_TOKEN');
      }
      
      return false;
    }
  }

  /**
   * Deploy commands with comprehensive error handling
   */
  async deployCommands() {
    try {
      console.log(`🚀 Deploying ${this.commands.length} commands...`);

      // Test permissions first
      const hasPermissions = await this.testPermissions();
      if (!hasPermissions) {
        console.log('⚠️ Permission test failed, attempting alternative deployment...');
        return await this.tryAlternativeDeployment();
      }

      // Deploy to guild (preferred method)
      const data = await this.rest.put(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID),
        { body: this.commands }
      );

      console.log(`\n✅ Successfully deployed ${data.length} commands!`);
      
      // List deployed commands
      console.log('\n📋 Deployed commands:');
      data.forEach(cmd => {
        console.log(`   • /${cmd.name} - ${cmd.description}`);
      });

      return { success: true, count: data.length, method: 'guild' };

    } catch (error) {
      console.error('\n❌ Guild deployment failed:', error.message);
      
      // Try alternative deployment methods
      console.log('🔄 Attempting alternative deployment methods...');
      return await this.tryAlternativeDeployment();
    }
  }

  /**
   * Try alternative deployment methods
   */
  async tryAlternativeDeployment() {
    // Method 1: Global deployment
    try {
      console.log('📡 Attempting global command deployment...');
      
      const globalData = await this.rest.put(
        Routes.applicationCommands(this.applicationId),
        { body: this.commands }
      );

      console.log(`✅ Global deployment successful! ${globalData.length} commands deployed.`);
      console.log('🕐 Note: Global commands take up to 1 hour to appear in servers.');
      
      return { success: true, count: globalData.length, method: 'global' };
      
    } catch (globalError) {
      console.error('❌ Global deployment failed:', globalError.message);
    }

    // Method 2: Individual command deployment
    try {
      console.log('🔄 Attempting individual command deployment...');
      const results = [];
      
      for (const command of this.commands) {
        try {
          const result = await this.rest.post(
            Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID),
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
      
      if (successCount > 0) {
        console.log(`\n📊 Individual deployment: ${successCount}/${this.commands.length} successful`);
        return { success: true, count: successCount, method: 'individual', results };
      }
    } catch (individualError) {
      console.error('❌ Individual deployment failed:', individualError.message);
    }

    return { success: false, error: 'All deployment methods failed' };
  }

  /**
   * Show troubleshooting steps for common issues
   */
  showTroubleshootingSteps() {
    console.log('\n🔧 TROUBLESHOOTING STEPS:');
    console.log('═'.repeat(60));
    
    console.log('\n1️⃣ CHECK BOT INVITATION URL:');
    console.log('   The bot must be invited with these scopes:');
    console.log('   • bot');
    console.log('   • applications.commands');
    console.log('');
    console.log('   ✅ Correct invitation URL format:');
    console.log(`   https://discord.com/api/oauth2/authorize?client_id=${this.applicationId}&permissions=2048&scope=bot%20applications.commands`);
    
    console.log('\n2️⃣ VERIFY ENVIRONMENT VARIABLES:');
    console.log(`   • DISCORD_TOKEN: ${config.env.DISCORD_TOKEN ? '✅ Set' : '❌ Missing'}`);
    console.log(`   • APPLICATION_ID: ${config.env.APPLICATION_ID || this.applicationId ? '✅ Set' : '❌ Missing'}`);
    console.log(`   • GUILD_ID: ${config.env.GUILD_ID ? '✅ Set' : '❌ Missing'}`);
    
    console.log('\n3️⃣ CHECK BOT PERMISSIONS:');
    console.log('   In your Discord server, ensure the bot has:');
    console.log('   • "Use Slash Commands" permission');
    console.log('   • Bot role is above other restricted roles');
    
    console.log('\n4️⃣ RE-INVITE BOT IF NECESSARY:');
    console.log('   If issues persist:');
    console.log('   • Remove bot from server');
    console.log('   • Re-invite with the URL from step 1');
    console.log('   • Grant all requested permissions');
    
    console.log('\n' + '═'.repeat(60));
  }
}

// Main execution function
async function main() {
  console.log('🚀 Universal Discord Command Deployment Starting...\n');
  
  const deployer = new UniversalCommandDeployer();
  
  // Initialize deployer
  if (!(await deployer.initialize())) {
    console.error('\n❌ Deployment initialization failed. Please fix configuration issues.');
    process.exit(1);
  }
  
  // Load commands
  if (!deployer.loadCommands()) {
    console.error('\n❌ No commands were loaded successfully.');
    process.exit(1);
  }
  
  // Deploy commands
  const result = await deployer.deployCommands();
  
  if (result.success) {
    console.log('\n🎉 Deployment completed successfully!');
    console.log(`📊 Deployed ${result.count} commands using ${result.method} method`);
    
    console.log('\n💡 Next steps:');
    if (result.method === 'guild') {
      console.log('   • Commands should appear in Discord immediately');
    } else if (result.method === 'global') {
      console.log('   • Commands will appear in Discord within 1 hour');
    }
    console.log('   • Start your bot with: node index.js');
    console.log('   • Test commands in your Discord server');
    
    if (config.isTestMode()) {
      console.log('\n⚠️ TEST MODE is enabled - some features may be limited');
    }
    
    process.exit(0);
  } else {
    console.log('\n❌ Deployment failed completely.');
    console.log('Please follow the troubleshooting steps above or check your configuration.');
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('\n💥 Unexpected error during deployment:', error);
    console.error('Stack trace:', error.stack);
    process.exit(1);
  });
}

module.exports = UniversalCommandDeployer;