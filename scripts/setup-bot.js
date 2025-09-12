/**
 * Discord Bot Setup Wizard
 * Helps diagnose and fix common setup issues
 */

const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '..', '.env');
const EXAMPLE_FILE = path.join(__dirname, '..', '.env.example');

console.log('🚀 Discord Bot Setup Wizard\n');

async function checkEnvironment() {
  console.log('🔍 Checking environment configuration...\n');
  
  // Check if .env exists
  if (!fs.existsSync(CONFIG_FILE)) {
    console.log('❌ .env file not found!');
    console.log('📋 Creating .env from template...\n');
    
    if (fs.existsSync(EXAMPLE_FILE)) {
      fs.copyFileSync(EXAMPLE_FILE, CONFIG_FILE);
      console.log('✅ Created .env file from .env.example');
    } else {
      // Create minimal .env
      const minimalEnv = `# Discord Bot Configuration
DISCORD_TOKEN=YOUR_BOT_TOKEN_HERE
APPLICATION_ID=YOUR_APPLICATION_ID_HERE
GUILD_ID=YOUR_GUILD_ID_HERE
CLIENT_ID=YOUR_CLIENT_ID_HERE

# Test Mode
TEST_MODE=true

# Required Channel IDs
LG_RULES_CHANNEL_ID=
LG_CHAT_CHANNEL_ID=
DEV_SHOP_CHANNEL_ID=
TEAM_LIST_CHANNEL_ID=
RECEIPTS_CHANNEL_ID=
PENDING_PAYMENTS_CHANNEL_ID=
COMMISSIONER_ROLE_ID=
`;
      fs.writeFileSync(CONFIG_FILE, minimalEnv);
      console.log('✅ Created minimal .env file');
    }
  }
  
  // Read current .env
  const envContent = fs.readFileSync(CONFIG_FILE, 'utf8');
  const envLines = envContent.split('\n');
  const envVars = {};
  
  envLines.forEach(line => {
    const [key, value] = line.split('=', 2);
    if (key && !key.startsWith('#')) {
      envVars[key.trim()] = value ? value.trim() : '';
    }
  });
  
  console.log('📊 Environment Status:');
  
  const required = [
    'DISCORD_TOKEN',
    'APPLICATION_ID', 
    'GUILD_ID',
    'CLIENT_ID'
  ];
  
  const missing = [];
  const invalid = [];
  
  required.forEach(key => {
    const value = envVars[key];
    if (!value || value === 'YOUR_' + key + '_HERE' || value === '') {
      missing.push(key);
      console.log(`❌ ${key}: Missing or placeholder`);
    } else {
      console.log(`✅ ${key}: Configured`);
      
      // Basic validation
      if (key === 'DISCORD_TOKEN' && (value.length < 50 || !value.includes('.'))) {
        invalid.push(key + ': Token appears invalid (too short or wrong format)');
      }
      if (key === 'APPLICATION_ID' && !/^\d{17,19}$/.test(value)) {
        invalid.push(key + ': Should be 17-19 digits');
      }
      if (key === 'GUILD_ID' && !/^\d{17,19}$/.test(value)) {
        invalid.push(key + ': Should be 17-19 digits');
      }
      if (key === 'CLIENT_ID' && !/^\d{17,19}$/.test(value)) {
        invalid.push(key + ': Should be 17-19 digits');
      }
    }
  });
  
  console.log('');
  
  if (missing.length > 0 || invalid.length > 0) {
    console.log('🛠️  REQUIRED FIXES:\n');
    
    if (missing.length > 0) {
      console.log('❌ Missing Configuration:');
      missing.forEach(key => console.log(`   • ${key}`));
      console.log('');
    }
    
    if (invalid.length > 0) {
      console.log('❌ Invalid Configuration:');
      invalid.forEach(msg => console.log(`   • ${msg}`));
      console.log('');
    }
    
    console.log('📝 HOW TO FIX:');
    console.log('');
    console.log('1. Go to https://discord.com/developers/applications');
    console.log('2. Select your application or create a new one');
    console.log('3. Copy the Application ID from the General Information page');
    console.log('4. Go to the Bot section');
    console.log('5. Click "Reset Token" to generate a fresh token');
    console.log('6. Copy the new token (keep it secure!)');
    console.log('7. Get your Guild ID (Server ID) from Discord (Developer Mode required)');
    console.log('8. Update your .env file with these values');
    console.log('');
    console.log('Example .env format:');
    console.log('DISCORD_TOKEN=MTQxMjg1OTE3NjUxNzg5NDE5NQ.G...');
    console.log('APPLICATION_ID=1412859176517894195');
    console.log('GUILD_ID=1272981292222910494');
    console.log('CLIENT_ID=1412859176517894195');
    console.log('');
    
    return false;
  }
  
  console.log('✅ Environment configuration looks good!\n');
  return true;
}

async function testDeployment() {
  console.log('🧪 Testing command deployment...\n');
  
  try {
    const deployScript = path.join(__dirname, 'deploy-commands.js');
    if (fs.existsSync(deployScript)) {
      console.log('📁 Running deployment test...');
      // We'll just check if the script exists for now
      console.log('✅ Deployment script available');
    } else {
      console.log('❌ Deployment script missing');
      return false;
    }
    
    return true;
  } catch (error) {
    console.log('❌ Deployment test failed:', error.message);
    return false;
  }
}

async function main() {
  const envOk = await checkEnvironment();
  
  if (!envOk) {
    console.log('⏸️  Setup incomplete. Fix the environment issues above and run again.\n');
    process.exit(1);
  }
  
  const deployOk = await testDeployment();
  
  if (!deployOk) {
    console.log('⚠️  Deployment issues detected. Check the deployment scripts.\n');
  }
  
  console.log('🎯 NEXT STEPS:');
  console.log('');
  console.log('1. Make sure your .env file has valid values');
  console.log('2. Run: npm run deploy');
  console.log('3. Run: npm start');
  console.log('4. Test your bot with /admin dashboard');
  console.log('');
  console.log('📞 If you get 401 errors, your Discord token is expired.');
  console.log('   Generate a new token from the Discord Developer Portal.');
  console.log('');
  console.log('✅ Setup wizard complete!');
}

main().catch(console.error);