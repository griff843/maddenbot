/**
 * Bot startup script that bypasses all caching issues
 */

const fs = require('fs');

// Read .env file directly
const envContent = fs.readFileSync('.env', 'utf8');
const envVars = {};

envContent.split('\n').forEach(line => {
  if (line.includes('=') && !line.startsWith('#')) {
    const [key, value] = line.split('=', 2);
    if (key && value) {
      process.env[key.trim()] = value.trim();
    }
  }
});

console.log('🔄 Environment loaded from .env file directly');
console.log('🔐 Token preview:', process.env.DISCORD_TOKEN?.substring(0, 35) + '...');

// Clear all module cache
Object.keys(require.cache).forEach(key => {
  delete require.cache[key];
});

console.log('🧹 Module cache cleared');

// Now start the bot
console.log('🚀 Starting bot with fresh environment...\n');

// Load the bot
require('./index.js');