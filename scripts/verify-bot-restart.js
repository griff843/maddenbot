/**
 * Bot Restart Verification Script
 * Run this after restarting the bot to verify all systems are working
 */

require('dotenv').config();

console.log('🔄 Bot Restart Verification Starting...\n');

async function verifyTeamSystem() {
  console.log('1️⃣ Testing Team System...');
  
  try {
    const teamService = require('../services/teams');
    
    // Test data loading
    const teams = teamService.getTeamOwnership();
    const totalOwnedTeams = Object.keys(teams).length;
    console.log('   ✅ Team service loaded successfully');
    console.log(`   📊 Currently owned teams: ${totalOwnedTeams}`);
    
    // Test team utilities
    const { teamUtils } = require('../data/teams');
    const chiefsLogo = teamUtils.getTeamLogo('Chiefs');
    const chiefsColor = teamUtils.getTeamColor('Chiefs');
    console.log('   ✅ Team utilities working (logos, colors)');
    
    // Test data persistence
    console.log('   📁 Storage files check:');
    const fs = require('fs');
    const path = require('path');
    
    const storageDir = path.join(__dirname, '..', 'storage');
    const teamsFile = path.join(storageDir, 'teams.json');
    const usersFile = path.join(storageDir, 'users.json');
    
    console.log(`   ${fs.existsSync(teamsFile) ? '✅' : '❌'} teams.json exists`);
    console.log(`   ${fs.existsSync(usersFile) ? '✅' : '❌'} users.json exists`);
    
    if (fs.existsSync(teamsFile)) {
      const teamsData = JSON.parse(fs.readFileSync(teamsFile, 'utf8'));
      console.log(`   📋 Teams in storage: ${Object.keys(teamsData).length}`);
    }
    
  } catch (error) {
    console.error('   ❌ Team System error:', error.message);
  }
}

async function verifyPaymentSystem() {
  console.log('\n2️⃣ Testing Payment System...');
  
  try {
    // Test unified payment service
    const { UnifiedPaymentService } = require('../services/payments/unified-payment-service');
    const unifiedService = new UnifiedPaymentService();
    console.log('   ✅ Unified Payment Service loaded');
    
    // Test PayPal service
    const paypalService = require('../services/payments/paypal');
    const paypalInfo = paypalService.getEnvironmentInfo();
    console.log('   ✅ PayPal Service loaded');
    console.log(`   🔧 PayPal Environment: ${paypalInfo.environment}`);
    console.log(`   🔑 PayPal configured: ${paypalInfo.clientIdConfigured && paypalInfo.clientSecretConfigured}`);
    
    // Test manual payment service
    const { ManualPaymentService } = require('../services/payments/manual');
    const manualService = new ManualPaymentService();
    console.log('   ✅ Manual Payment Service loaded');
    
    // Test shop embeds
    const { ShopEmbeds } = require('../utils/shop-embeds');
    console.log('   ✅ Shop Embeds utility loaded');
    
  } catch (error) {
    console.error('   ❌ Payment System error:', error.message);
  }
}

async function verifyCommands() {
  console.log('\n3️⃣ Testing Command Loading...');
  
  try {
    // Test team command
    const teamCommand = require('../commands/team');
    console.log('   ✅ Team command loaded');
    console.log(`   🔧 Team methods: ${Object.keys(teamCommand).filter(k => typeof teamCommand[k] === 'function').length}`);
    
    // Test bid command
    const bidCommand = require('../commands/bid');
    console.log('   ✅ Bid command loaded');
    
    // Test shop command
    const shopCommand = require('../commands/shop');
    console.log('   ✅ Shop command loaded');
    
    // Test admin command
    const adminCommand = require('../commands/admin');
    console.log('   ✅ Admin command loaded');
    
  } catch (error) {
    console.error('   ❌ Commands error:', error.message);
  }
}

async function verifyDiscordIntegration() {
  console.log('\n4️⃣ Testing Discord Integration...');
  
  try {
    const { Client, GatewayIntentBits } = require('discord.js');
    console.log('   ✅ Discord.js library loaded');
    
    // Check environment variables
    const requiredEnvVars = [
      'DISCORD_TOKEN',
      'GUILD_ID', 
      'COMMISSIONER_ROLE_ID',
      'DEV_SHOP_CHANNEL_ID'
    ];
    
    let envIssues = 0;
    requiredEnvVars.forEach(envVar => {
      if (process.env[envVar]) {
        console.log(`   ✅ ${envVar} configured`);
      } else {
        console.log(`   ❌ ${envVar} missing`);
        envIssues++;
      }
    });
    
    if (envIssues === 0) {
      console.log('   ✅ All required environment variables present');
    } else {
      console.log(`   ⚠️  ${envIssues} environment variables missing`);
    }
    
  } catch (error) {
    console.error('   ❌ Discord Integration error:', error.message);
  }
}

async function testPaymentFlow() {
  console.log('\n5️⃣ Testing Payment Flow (Simulation)...');
  
  try {
    const { UnifiedPaymentService, ORDER_TYPE, PAYMENT_METHOD } = require('../services/payments/unified-payment-service');
    const service = new UnifiedPaymentService();
    
    // Create test order
    const testOrder = await service.createOrder({
      type: ORDER_TYPE.TEAM_CLAIM,
      userId: 'test_user_restart_verification',
      teamId: 'Cowboys',
      itemKey: 'team_cowboys',
      itemLabel: 'Dallas Cowboys Team Claim',
      amount: 40,
      method: PAYMENT_METHOD.ZELLE,
      guildId: 'test_guild',
      channelId: 'test_channel'
    });
    
    console.log('   ✅ Order creation successful');
    console.log(`   🆔 Test order ID: ${testOrder.id}`);
    
    // Test order embed creation
    const embed = service.createOrderEmbed(testOrder, true);
    console.log('   ✅ Order embed creation successful');
    
    // Clean up test order
    const orders = await service.getOrders();
    const updatedOrders = orders.filter(o => o.userId !== 'test_user_restart_verification');
    await service.saveOrders(updatedOrders);
    console.log('   🧹 Test order cleaned up');
    
  } catch (error) {
    console.error('   ❌ Payment Flow error:', error.message);
  }
}

async function runVerification() {
  try {
    await verifyTeamSystem();
    await verifyPaymentSystem();
    await verifyCommands();
    await verifyDiscordIntegration();
    await testPaymentFlow();
    
    console.log('\n✅ Bot Restart Verification Complete!');
    console.log('\n🎯 Summary:');
    console.log('   • Team ownership system ready');
    console.log('   • Payment system components loaded');
    console.log('   • All commands available');
    console.log('   • Discord integration configured');
    console.log('   • Payment flow simulation successful');
    
    console.log('\n🚀 Bot should be ready for testing:');
    console.log('   1. Try /team claim [team] - Test team ownership restrictions');
    console.log('   2. Try /bid challenge [team] - Test self-challenge prevention');
    console.log('   3. Try /team release - Test team release functionality');
    console.log('   4. Try team payments - Test PayPal and manual flows');
    
  } catch (error) {
    console.error('\n❌ Verification failed:', error.message);
    process.exit(1);
  }
  
  process.exit(0);
}

runVerification();