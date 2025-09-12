/**
 * Discord Bot Diagnostic Tool
 * Helps identify specific authentication and setup issues
 */

require('dotenv').config();

console.log('🩺 Discord Bot Diagnostic Tool\n');

console.log('📋 Environment Check:');
console.log('DISCORD_TOKEN length:', process.env.DISCORD_TOKEN?.length || 'NOT SET');
console.log('APPLICATION_ID:', process.env.APPLICATION_ID || 'NOT SET');
console.log('GUILD_ID:', process.env.GUILD_ID || 'NOT SET');
console.log('CLIENT_ID:', process.env.CLIENT_ID || 'NOT SET');

if (process.env.DISCORD_TOKEN) {
  const tokenParts = process.env.DISCORD_TOKEN.split('.');
  console.log('Token structure:', tokenParts.map(p => p.length));
  
  // Decode the first part to get bot ID
  try {
    const botId = Buffer.from(tokenParts[0], 'base64').toString();
    console.log('Bot ID from token:', botId);
    
    if (process.env.APPLICATION_ID && botId !== process.env.APPLICATION_ID) {
      console.log('❌ MISMATCH: Token bot ID does not match APPLICATION_ID!');
      console.log('   Token says bot ID is:', botId);
      console.log('   .env says APPLICATION_ID is:', process.env.APPLICATION_ID);
      console.log('   FIX: Update APPLICATION_ID to match the bot ID from the token');
    } else {
      console.log('✅ Bot ID matches APPLICATION_ID');
    }
  } catch (error) {
    console.log('❌ Could not decode bot ID from token');
  }
}

console.log('\n🔧 Troubleshooting Steps:');
console.log('');
console.log('1. VERIFY TOKEN:');
console.log('   • Go to https://discord.com/developers/applications');
console.log('   • Select your application');
console.log('   • Bot section → Reset Token');
console.log('   • Copy the ENTIRE token immediately');
console.log('   • Paste into .env file');
console.log('');
console.log('2. CHECK BOT INVITE:');
console.log('   • OAuth2 → URL Generator');
console.log('   • Scopes: bot, applications.commands');
console.log('   • Bot Permissions: Administrator (for testing)');
console.log('   • Copy URL and re-invite bot to server');
console.log('');
console.log('3. VERIFY SERVER:');
console.log('   • Make sure GUILD_ID matches your Discord server');
console.log('   • Enable Developer Mode in Discord');
console.log('   • Right-click server → Copy ID');
console.log('');
console.log('4. COMMON MISTAKES:');
console.log('   • Copying partial token (missing characters)');
console.log('   • Using wrong APPLICATION_ID');
console.log('   • Bot not invited with correct permissions');
console.log('   • Token from different bot application');

console.log('\n🌐 Testing basic connectivity...');

// Simple HTTP test to Discord API
const https = require('https');

const testToken = process.env.DISCORD_TOKEN;
if (testToken) {
  const options = {
    hostname: 'discord.com',
    path: '/api/v10/users/@me',
    method: 'GET',
    headers: {
      'Authorization': `Bot ${testToken}`,
      'User-Agent': 'DiscordBot (diagnostic, 1.0)'
    }
  };

  const req = https.request(options, (res) => {
    let data = '';
    
    res.on('data', (chunk) => {
      data += chunk;
    });
    
    res.on('end', () => {
      console.log('HTTP Status:', res.statusCode);
      
      if (res.statusCode === 200) {
        const user = JSON.parse(data);
        console.log('✅ Token is VALID!');
        console.log('🤖 Bot username:', user.username);
        console.log('🆔 Bot ID:', user.id);
        console.log('');
        console.log('If you see this but the bot still fails:');
        console.log('• Check bot permissions in your Discord server');
        console.log('• Verify the bot is invited to the correct server');
        console.log('• Make sure GUILD_ID is correct');
      } else if (res.statusCode === 401) {
        console.log('❌ Token is INVALID or EXPIRED');
        console.log('Response:', data);
      } else {
        console.log('❓ Unexpected response:', res.statusCode);
        console.log('Response:', data);
      }
    });
  });

  req.on('error', (error) => {
    console.log('❌ Network error:', error.message);
  });

  req.setTimeout(10000, () => {
    console.log('❌ Request timeout');
    req.destroy();
  });

  req.end();
} else {
  console.log('❌ No token to test');
}