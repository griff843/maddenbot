/**
 * Comprehensive Discord Bot Diagnostic Tool
 * Identifies "invisible errors" that don't appear in standard bot logs
 */

require('dotenv').config();
const { Client, GatewayIntentBits } = require('discord.js');
const fs = require('fs');

class BotDiagnostic {
  constructor() {
    this.results = [];
    this.client = new Client({ intents: [GatewayIntentBits.Guilds] });
  }

  log(status, test, message) {
    const emoji = status === 'pass' ? '✅' : status === 'fail' ? '❌' : '⚠️';
    const result = `${emoji} ${test}: ${message}`;
    console.log(result);
    this.results.push({ status, test, message });
  }

  async runDiagnostic() {
    console.log('🔍 Starting comprehensive Discord bot diagnostic...\n');

    try {
      // Test 1: Environment Variables
      this.testEnvironmentVariables();

      // Test 2: Bot Token
      await this.testBotToken();

      // Test 3: Guild Access
      await this.testGuildAccess();

      // Test 4: Command Registration
      await this.testCommandRegistration();

      // Test 5: Permissions
      await this.testBotPermissions();

      // Test 6: File Structure
      this.testFileStructure();

      // Test 7: API Health
      await this.testAPIHealth();

    } catch (error) {
      this.log('fail', 'CRITICAL ERROR', error.message);
    } finally {
      await this.client.destroy();
      this.generateReport();
    }
  }

  testEnvironmentVariables() {
    const required = ['DISCORD_TOKEN', 'GUILD_ID', 'COMMISSIONER_ROLE_ID'];
    let allPresent = true;

    for (const envVar of required) {
      if (process.env[envVar]) {
        this.log('pass', `ENV_${envVar}`, 'Present');
      } else {
        this.log('fail', `ENV_${envVar}`, 'Missing!');
        allPresent = false;
      }
    }

    if (allPresent) {
      this.log('pass', 'ENVIRONMENT', 'All required variables present');
    } else {
      this.log('fail', 'ENVIRONMENT', 'Missing required environment variables');
    }
  }

  async testBotToken() {
    try {
      await this.client.login(process.env.DISCORD_TOKEN);
      this.log('pass', 'BOT_TOKEN', 'Valid and authenticated');
      this.log('pass', 'BOT_LOGIN', `Logged in as: ${this.client.user.tag}`);
    } catch (error) {
      this.log('fail', 'BOT_TOKEN', `Invalid: ${error.message}`);
      throw error;
    }
  }

  async testGuildAccess() {
    try {
      const guild = await this.client.guilds.fetch(process.env.GUILD_ID);
      this.log('pass', 'GUILD_ACCESS', `Can access guild: ${guild.name}`);
      
      const botMember = await guild.members.fetch(this.client.user.id);
      this.log('pass', 'BOT_MEMBER', `Bot is member of guild`);
      
      return guild;
    } catch (error) {
      this.log('fail', 'GUILD_ACCESS', `Cannot access guild: ${error.message}`);
      this.log('warn', 'SOLUTION', 'Bot may need to be re-invited to the server');
      return null;
    }
  }

  async testCommandRegistration() {
    try {
      const commands = await this.client.application.commands.fetch({ guildId: process.env.GUILD_ID });
      
      if (commands.size > 0) {
        this.log('pass', 'COMMANDS', `${commands.size} commands registered`);
        commands.forEach(cmd => {
          this.log('pass', `CMD_${cmd.name.toUpperCase()}`, 'Registered');
        });
      } else {
        this.log('fail', 'COMMANDS', 'No commands registered');
        this.log('warn', 'SOLUTION', 'Run: npm run deploy');
      }
    } catch (error) {
      this.log('fail', 'COMMAND_CHECK', `Error checking commands: ${error.message}`);
    }
  }

  async testBotPermissions() {
    try {
      const guild = await this.client.guilds.fetch(process.env.GUILD_ID);
      const botMember = await guild.members.fetch(this.client.user.id);
      
      const requiredPermissions = [
        'SendMessages',
        'UseSlashCommands', 
        'EmbedLinks',
        'ManageMessages',
        'ManageRoles'
      ];

      let hasAllPermissions = true;
      
      for (const permission of requiredPermissions) {
        if (botMember.permissions.has(permission)) {
          this.log('pass', `PERM_${permission}`, 'Granted');
        } else {
          this.log('fail', `PERM_${permission}`, 'Missing!');
          hasAllPermissions = false;
        }
      }

      if (hasAllPermissions) {
        this.log('pass', 'PERMISSIONS', 'All required permissions granted');
      } else {
        this.log('fail', 'PERMISSIONS', 'Missing required permissions');
        this.log('warn', 'SOLUTION', 'Check bot role permissions in Discord server settings');
      }

    } catch (error) {
      this.log('fail', 'PERMISSION_CHECK', `Cannot check permissions: ${error.message}`);
    }
  }

  testFileStructure() {
    const requiredFiles = [
      'commands/admin.js',
      'commands/team.js',
      'commands/wallet.js',
      'commands/shop.js',
      'services/teams.js',
      'services/wallet.js',
      'data/teams.js',
      'config.js'
    ];

    let allPresent = true;

    for (const file of requiredFiles) {
      if (fs.existsSync(file)) {
        this.log('pass', `FILE_${file.replace('/', '_')}`, 'Present');
      } else {
        this.log('fail', `FILE_${file.replace('/', '_')}`, 'Missing!');
        allPresent = false;
      }
    }

    if (allPresent) {
      this.log('pass', 'FILE_STRUCTURE', 'All required files present');
    }
  }

  async testAPIHealth() {
    try {
      const start = Date.now();
      await this.client.user.fetch();
      const latency = Date.now() - start;
      
      if (latency < 1000) {
        this.log('pass', 'API_HEALTH', `Excellent (${latency}ms)`);
      } else if (latency < 3000) {
        this.log('warn', 'API_HEALTH', `Slow (${latency}ms)`);
      } else {
        this.log('fail', 'API_HEALTH', `Very slow (${latency}ms)`);
      }
    } catch (error) {
      this.log('fail', 'API_HEALTH', `API communication failed: ${error.message}`);
    }
  }

  generateReport() {
    console.log('\n' + '='.repeat(60));
    console.log('🔍 DIAGNOSTIC SUMMARY');
    console.log('='.repeat(60));

    const passed = this.results.filter(r => r.status === 'pass').length;
    const failed = this.results.filter(r => r.status === 'fail').length;
    const warnings = this.results.filter(r => r.status === 'warn').length;

    console.log(`✅ Passed: ${passed}`);
    console.log(`❌ Failed: ${failed}`);
    console.log(`⚠️  Warnings: ${warnings}`);

    if (failed === 0) {
      console.log('\n🎉 All critical tests passed! Bot should be working correctly.');
      console.log('💡 If users still report errors, check Discord server permissions.');
    } else {
      console.log('\n🚨 Critical issues found that need immediate attention:');
      this.results.filter(r => r.status === 'fail').forEach(result => {
        console.log(`   ❌ ${result.test}: ${result.message}`);
      });
    }

    // Generate invite link suggestion
    console.log('\n🔗 RECOMMENDED BOT INVITE LINK:');
    console.log(`https://discord.com/api/oauth2/authorize?client_id=${this.client.user?.id || 'YOUR_BOT_ID'}&permissions=8&scope=bot%20applications.commands`);

    console.log('\n📋 Next steps:');
    console.log('1. Fix any failed tests above');
    console.log('2. Re-run diagnostic: npm run diagnostic');
    console.log('3. Test commands in Discord');
    console.log('4. Monitor bot logs for real-time errors');

    // Save report to file
    const report = {
      timestamp: new Date().toISOString(),
      summary: { passed, failed, warnings },
      results: this.results
    };

    fs.writeFileSync('diagnostic-report.json', JSON.stringify(report, null, 2));
    console.log('\n📄 Detailed report saved to: diagnostic-report.json');
  }
}

// Run diagnostic if called directly
if (require.main === module) {
  const diagnostic = new BotDiagnostic();
  diagnostic.runDiagnostic().catch(console.error);
}

module.exports = BotDiagnostic;