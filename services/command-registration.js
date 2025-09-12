/**
 * Automatic Command Registration Service
 * 
 * Handles automatic registration of Discord slash commands during bot startup.
 * This ensures commands are always up-to-date without manual deployment.
 */

const { REST, Routes } = require('discord.js');
const config = require('../config');

class CommandRegistrationService {
  constructor(client) {
    this.client = client;
    this.rest = new REST({ version: '10' }).setToken(config.env.DISCORD_TOKEN);
    this.applicationId = null;
  }

  /**
   * Initialize the service and get application ID
   */
  async initialize() {
    try {
      // Get APPLICATION_ID
      this.applicationId = config.getApplicationId();
      
      if (!this.applicationId) {
        // Fallback: extract from token
        const tokenParts = config.env.DISCORD_TOKEN.split('.');
        if (tokenParts.length >= 1) {
          this.applicationId = Buffer.from(tokenParts[0], 'base64').toString();
        }
      }
      
      if (!this.applicationId) {
        throw new Error('Could not determine Application ID');
      }
      
      return true;
    } catch (error) {
      console.error('❌ Command registration service initialization failed:', error.message);
      return false;
    }
  }

  /**
   * Get all loaded commands from the client
   */
  getLoadedCommands() {
    const commands = [];
    
    if (this.client.commands && this.client.commands.size > 0) {
      this.client.commands.forEach(command => {
        if (command.data) {
          commands.push(command.data.toJSON());
        }
      });
    }
    
    return commands;
  }

  /**
   * Check if commands need to be updated
   */
  async checkIfUpdateNeeded(localCommands) {
    try {
      const remoteCommands = await this.rest.get(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID)
      );

      // Simple check: compare command count and names
      if (localCommands.length !== remoteCommands.length) {
        return true;
      }

      const localNames = new Set(localCommands.map(cmd => cmd.name));
      const remoteNames = new Set(remoteCommands.map(cmd => cmd.name));
      
      for (const name of localNames) {
        if (!remoteNames.has(name)) {
          return true;
        }
      }
      
      for (const name of remoteNames) {
        if (!localNames.has(name)) {
          return true;
        }
      }

      return false;
    } catch (error) {
      console.warn('⚠️ Could not check remote commands, assuming update needed:', error.message);
      return true;
    }
  }

  /**
   * Register commands automatically
   */
  async registerCommands(force = false) {
    try {
      if (!await this.initialize()) {
        return { success: false, error: 'Initialization failed' };
      }

      const localCommands = this.getLoadedCommands();
      
      if (localCommands.length === 0) {
        console.warn('⚠️ No commands found to register');
        return { success: false, error: 'No commands loaded' };
      }

      // Check if update is needed (unless forced)
      if (!force && !await this.checkIfUpdateNeeded(localCommands)) {
        console.log('✅ Commands are up-to-date, skipping registration');
        return { success: true, skipped: true, count: localCommands.length };
      }

      console.log(`🔄 Registering ${localCommands.length} commands...`);

      // Deploy commands
      const data = await this.rest.put(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID),
        { body: localCommands }
      );

      console.log(`✅ Successfully registered ${data.length} slash commands`);
      
      // Log registered commands in test mode
      if (config.isTestMode()) {
        console.log('📋 Registered commands:');
        data.forEach(cmd => {
          console.log(`   • /${cmd.name}`);
        });
      }

      return { success: true, count: data.length };

    } catch (error) {
      console.error('❌ Command registration failed:', error.message);
      
      // Don't fail bot startup for command registration issues
      if (error.code === 50001) {
        console.warn('⚠️ Missing permissions for command registration - commands may need manual deployment');
        console.warn('💡 Bot will continue to run, but slash commands may not work');
      } else if (error.code === 0 || error.code === 401) {
        console.warn('⚠️ Token authentication issue for command registration');
      }
      
      return { success: false, error: error.message };
    }
  }

  /**
   * Register a single command (for dynamic command addition)
   */
  async registerSingleCommand(command) {
    try {
      if (!await this.initialize()) {
        return { success: false, error: 'Initialization failed' };
      }

      const commandData = command.data ? command.data.toJSON() : command;

      const result = await this.rest.post(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID),
        { body: commandData }
      );

      console.log(`✅ Registered single command: /${commandData.name}`);
      return { success: true, command: result };

    } catch (error) {
      console.error(`❌ Failed to register command ${commandData?.name}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Remove a single command
   */
  async removeCommand(commandName) {
    try {
      if (!await this.initialize()) {
        return { success: false, error: 'Initialization failed' };
      }

      const commands = await this.rest.get(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID)
      );

      const command = commands.find(cmd => cmd.name === commandName);
      if (!command) {
        return { success: false, error: 'Command not found' };
      }

      await this.rest.delete(
        Routes.applicationGuildCommand(this.applicationId, config.env.GUILD_ID, command.id)
      );

      console.log(`✅ Removed command: /${commandName}`);
      return { success: true };

    } catch (error) {
      console.error(`❌ Failed to remove command ${commandName}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Clear all guild commands (for cleanup)
   */
  async clearAllCommands() {
    try {
      if (!await this.initialize()) {
        return { success: false, error: 'Initialization failed' };
      }

      await this.rest.put(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID),
        { body: [] }
      );

      console.log('✅ Cleared all guild commands');
      return { success: true };

    } catch (error) {
      console.error('❌ Failed to clear commands:', error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get information about current registered commands
   */
  async getRegisteredCommands() {
    try {
      if (!await this.initialize()) {
        return { success: false, error: 'Initialization failed' };
      }

      const commands = await this.rest.get(
        Routes.applicationGuildCommands(this.applicationId, config.env.GUILD_ID)
      );

      return { 
        success: true, 
        commands: commands.map(cmd => ({
          name: cmd.name,
          description: cmd.description,
          id: cmd.id
        }))
      };

    } catch (error) {
      console.error('❌ Failed to get registered commands:', error.message);
      return { success: false, error: error.message };
    }
  }
}

module.exports = CommandRegistrationService;