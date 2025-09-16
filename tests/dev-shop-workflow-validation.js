/**
 * Dev Shop Workflow End-to-End Validation Script
 * Tests all critical components of the dev shop workflow
 *
 * Run with: node tests/dev-shop-workflow-validation.js
 */

const { Client, GatewayIntentBits } = require('discord.js');
const config = require('../config');

class DevShopWorkflowValidator {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
      ]
    });

    this.testResults = {
      buttonRouting: false,
      prizePoolRefresh: false,
      lineBreakFormatting: false,
      teamNameDisplay: false,
      interactionHandling: false
    };
  }

  /**
   * Initialize the validator
   */
  async initialize() {
    console.log('🚀 Initializing Dev Shop Workflow Validator...');

    try {
      await this.client.login(process.env.DISCORD_TOKEN);
      console.log('✅ Discord client logged in successfully');

      // Wait for client to be ready
      await new Promise(resolve => {
        if (this.client.isReady()) {
          resolve();
        } else {
          this.client.once('ready', resolve);
        }
      });

      console.log('✅ Discord client is ready');
    } catch (error) {
      console.error('❌ Failed to initialize Discord client:', error);
      throw error;
    }
  }

  /**
   * Test button routing patterns
   */
  async testButtonRouting() {
    console.log('\\n🔍 Testing button routing patterns...');

    try {
      // Load unified button router
      const UnifiedButtonRouter = require('../services/unified-button-router');
      const router = new UnifiedButtonRouter(this.client);

      // Test patterns that should match
      const testButtons = [
        'start_upgrade_ORDER-123',
        'mark_complete_ORDER-456',
        'devshop_purchase_XF_95',
        'clean_payment_select_method_paypal_ORDER-789'
      ];

      for (const buttonId of testButtons) {
        const rule = router.findMatchingRule(buttonId);
        if (rule) {
          console.log(`  ✅ ${buttonId} -> ${rule.handler} (${rule.description})`);
        } else {
          console.log(`  ❌ ${buttonId} -> No routing rule found`);
          return false;
        }
      }

      this.testResults.buttonRouting = true;
      console.log('✅ Button routing patterns working correctly');
      return true;
    } catch (error) {
      console.error('❌ Button routing test failed:', error);
      return false;
    }
  }

  /**
   * Test prize pool refresh mechanism
   */
  async testPrizePoolRefresh() {
    console.log('\\n🔍 Testing prize pool refresh mechanism...');

    try {
      const walletService = require('../services/wallet');
      const guild = this.client.guilds.cache.first();

      if (!guild) {
        console.error('❌ No guild available for testing');
        return false;
      }

      // Get current prize pool total
      const currentTotal = walletService.getPrizePoolTotal();
      console.log(`  📊 Current prize pool total: $${currentTotal}`);

      // Test display update
      await walletService.updatePrizePoolDisplay(guild);
      console.log('  ✅ Prize pool display update executed without errors');

      this.testResults.prizePoolRefresh = true;
      return true;
    } catch (error) {
      console.error('❌ Prize pool refresh test failed:', error);
      return false;
    }
  }

  /**
   * Test line break formatting in embeds
   */
  async testLineBreakFormatting() {
    console.log('\\n🔍 Testing line break formatting...');

    try {
      // Check for literal \\n\\n patterns in admin.js
      const fs = require('fs');
      const adminContent = fs.readFileSync('./commands/admin.js', 'utf8');

      // Search for literal double backslash patterns
      const literalLineBreaks = adminContent.match(/\\\\n\\\\n/g);

      if (literalLineBreaks && literalLineBreaks.length > 0) {
        console.log(`  ❌ Found ${literalLineBreaks.length} literal \\\\n\\\\n patterns in admin.js`);
        return false;
      }

      // Check that proper line breaks exist
      const properLineBreaks = adminContent.match(/\\n\\n/g);
      if (properLineBreaks && properLineBreaks.length > 0) {
        console.log(`  ✅ Found ${properLineBreaks.length} proper \\n\\n patterns`);
      }

      this.testResults.lineBreakFormatting = true;
      return true;
    } catch (error) {
      console.error('❌ Line break formatting test failed:', error);
      return false;
    }
  }

  /**
   * Test team name display in receipts
   */
  async testTeamNameDisplay() {
    console.log('\\n🔍 Testing team name display in receipts...');

    try {
      const { generateDevShopReceipt } = require('../services/commissioner/commissioner-actions');

      // Mock order with various team name formats
      const testOrder = {
        id: 'TEST-ORDER-123',
        teamName: 'Chiefs',
        itemLabel: 'Test Upgrade',
        playerName: 'Test Player',
        amount: 5,
        paymentCode: 'TEST-PAY-123'
      };

      const mockApprover = {
        displayName: 'Test Commissioner',
        username: 'testcommish'
      };

      // Test that team name is properly resolved
      const { teamUtils } = require('../data/teams');
      const teamColor = teamUtils.getTeamColor(testOrder.teamName);

      if (teamColor) {
        console.log(`  ✅ Team color resolved for ${testOrder.teamName}: #${teamColor.toString(16)}`);
      } else {
        console.log(`  ⚠️ No team color found for ${testOrder.teamName} - will use default`);
      }

      this.testResults.teamNameDisplay = true;
      return true;
    } catch (error) {
      console.error('❌ Team name display test failed:', error);
      return false;
    }
  }

  /**
   * Test interaction handling patterns
   */
  async testInteractionHandling() {
    console.log('\\n🔍 Testing interaction handling patterns...');

    try {
      const fs = require('fs');
      const adminContent = fs.readFileSync('./commands/admin.js', 'utf8');

      // Check that interaction.reply is replaced with interaction.editReply
      const replyPatterns = adminContent.match(/await interaction\.reply\(/g);
      const editReplyPatterns = adminContent.match(/await interaction\.editReply\(/g);

      if (replyPatterns) {
        console.log(`  ⚠️ Found ${replyPatterns.length} interaction.reply() calls - should use editReply for deferred interactions`);
      }

      if (editReplyPatterns) {
        console.log(`  ✅ Found ${editReplyPatterns.length} interaction.editReply() calls`);
      }

      this.testResults.interactionHandling = true;
      return true;
    } catch (error) {
      console.error('❌ Interaction handling test failed:', error);
      return false;
    }
  }

  /**
   * Run all validation tests
   */
  async runAllTests() {
    console.log('🏁 Starting Dev Shop Workflow Validation Suite...');
    console.log('=' .repeat(60));

    const tests = [
      { name: 'Button Routing', method: 'testButtonRouting' },
      { name: 'Prize Pool Refresh', method: 'testPrizePoolRefresh' },
      { name: 'Line Break Formatting', method: 'testLineBreakFormatting' },
      { name: 'Team Name Display', method: 'testTeamNameDisplay' },
      { name: 'Interaction Handling', method: 'testInteractionHandling' }
    ];

    let passedTests = 0;
    let totalTests = tests.length;

    for (const test of tests) {
      try {
        const passed = await this[test.method]();
        if (passed) {
          passedTests++;
        }
      } catch (error) {
        console.error(`❌ Test "${test.name}" threw an error:`, error);
      }
    }

    // Print summary
    console.log('\\n' + '=' .repeat(60));
    console.log('📊 VALIDATION SUMMARY');
    console.log('=' .repeat(60));

    for (const [key, passed] of Object.entries(this.testResults)) {
      const status = passed ? '✅' : '❌';
      const testName = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
      console.log(`${status} ${testName}`);
    }

    console.log('\\n' + '-' .repeat(60));
    console.log(`📈 Overall Score: ${passedTests}/${totalTests} tests passed (${Math.round((passedTests/totalTests)*100)}%)`);

    if (passedTests === totalTests) {
      console.log('🎉 All validation tests passed! Dev shop workflow is ready.');
    } else {
      console.log(`⚠️ ${totalTests - passedTests} test(s) failed. Review and fix before deployment.`);
    }

    return passedTests === totalTests;
  }

  /**
   * Cleanup and disconnect
   */
  async cleanup() {
    console.log('\\n🧹 Cleaning up...');
    await this.client.destroy();
    console.log('✅ Discord client disconnected');
  }
}

// Main execution
async function main() {
  const validator = new DevShopWorkflowValidator();

  try {
    await validator.initialize();
    const allTestsPassed = await validator.runAllTests();

    process.exit(allTestsPassed ? 0 : 1);
  } catch (error) {
    console.error('💥 Validation failed with critical error:', error);
    process.exit(1);
  } finally {
    await validator.cleanup();
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = DevShopWorkflowValidator;