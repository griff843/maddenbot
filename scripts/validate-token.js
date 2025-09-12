/**
 * Discord Token Validation Utility
 * Tests if the provided Discord token is valid
 */

const { REST } = require('discord.js');
require('dotenv').config();

async function validateToken() {
  console.log('🔍 Discord Token Validation\n');
  
  const token = process.env.DISCORD_TOKEN;
  const applicationId = process.env.APPLICATION_ID || process.env.CLIENT_ID;
  
  // Basic format checks
  console.log('📋 Basic Validation:');
  
  if (!token) {
    console.log('❌ DISCORD_TOKEN is not set in .env file');
    return false;
  }
  
  if (token === 'YOUR_BOT_TOKEN_HERE' || token === 'your_discord_bot_token_here') {
    console.log('❌ DISCORD_TOKEN is still a placeholder');
    return false;
  }
  
  if (token.length < 50) {
    console.log('❌ DISCORD_TOKEN appears too short (should be ~70 characters)');
    console.log(`   Current length: ${token.length}`);
    return false;
  }
  
  if (!token.includes('.')) {
    console.log('❌ DISCORD_TOKEN doesn\'t appear to be in correct format (missing dots)');
    return false;
  }
  
  console.log(`✅ Token format looks valid (${token.length} characters)`);
  console.log(`🔐 Token preview: ${token.substring(0, 20)}...${token.substring(token.length-10)}`);
  
  if (!applicationId) {
    console.log('⚠️  APPLICATION_ID not set - some tests will be skipped');
  } else {
    console.log(`✅ APPLICATION_ID: ${applicationId}`);
  }
  
  // API validation
  console.log('\n🌐 API Validation:');
  
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    
    console.log('📡 Testing Discord API connection...');
    
    // Test basic API access
    const application = await rest.get('/applications/@me');
    console.log(`✅ API connection successful`);
    console.log(`🤖 Bot name: ${application.name}`);
    console.log(`🆔 Bot ID: ${application.id}`);
    
    if (applicationId && application.id !== applicationId) {
      console.log(`⚠️  WARNING: APPLICATION_ID mismatch!`);
      console.log(`   .env file: ${applicationId}`);
      console.log(`   API returned: ${application.id}`);
      console.log(`   Fix: Update APPLICATION_ID in .env to ${application.id}`);
    }
    
    // Test command deployment permissions
    try {
      console.log('🛠️  Testing command deployment permissions...');
      await rest.get(`/applications/${application.id}/commands`);
      console.log('✅ Command deployment permissions OK');
    } catch (error) {
      console.log('❌ Command deployment test failed:', error.message);
    }
    
    return true;
    
  } catch (error) {
    console.log('❌ API validation failed:', error.message);
    
    if (error.code === 401 || error.status === 401) {
      console.log('\n🔑 TOKEN EXPIRED OR INVALID');
      console.log('Solutions:');
      console.log('1. Go to https://discord.com/developers/applications');
      console.log(`2. Select your application ${applicationId ? `(ID: ${applicationId})` : ''}`);
      console.log('3. Go to Bot section');
      console.log('4. Click "Reset Token" button');
      console.log('5. Copy the new token');
      console.log('6. Update DISCORD_TOKEN in your .env file');
      console.log('7. Save and try again');
    }
    
    return false;
  }
}

async function main() {
  const isValid = await validateToken();
  
  console.log('\n' + '='.repeat(50));
  
  if (isValid) {
    console.log('🎉 Token validation PASSED!');
    console.log('✅ Your Discord token is working correctly.');
    console.log('🚀 You can now run: npm start');
  } else {
    console.log('💥 Token validation FAILED!');
    console.log('❌ Fix the issues above and run this script again.');
    console.log('🔧 Or run: npm run setup');
    process.exit(1);
  }
}

main().catch(console.error);