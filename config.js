// Force fresh environment loading
delete require.cache[require.resolve('dotenv')];
require('dotenv').config();
const { loadConfig, saveConfig } = require('./services/storage');

class Config {
  constructor() {
    this.channels = loadConfig('channels') || {};
    this.env = {
      DISCORD_TOKEN: process.env.DISCORD_TOKEN,
      APPLICATION_ID: process.env.APPLICATION_ID,
      GUILD_ID: process.env.GUILD_ID,
      COMMISSIONER_ROLE_ID: process.env.COMMISSIONER_ROLE_ID,
      TEST_MODE: process.env.TEST_MODE === 'true',
      
      // Fixed channels
      LG_RULES_CHANNEL_ID: process.env.LG_RULES_CHANNEL_ID,
      LG_CHAT_CHANNEL_ID: process.env.LG_CHAT_CHANNEL_ID,
      DEV_SHOP_CHANNEL_ID: process.env.DEV_SHOP_CHANNEL_ID,
      RECEIPTS_CHANNEL_ID: process.env.RECEIPTS_CHANNEL_ID,
      POT_TOTALS_CHANNEL_ID: process.env.POT_TOTALS_CHANNEL_ID,
      TEAM_TIER_CHANNEL_ID: process.env.TEAM_TIER_CHANNEL_ID,
      TEAM_LIST_CHANNEL_ID: process.env.TEAM_LIST_CHANNEL_ID,
      PENDING_PAYMENTS_CHANNEL_ID: process.env.PENDING_PAYMENTS_CHANNEL_ID,
      
      // Configurable channels
      TIER1_BIDDING_CHANNEL_ID: process.env.TIER1_BIDDING_CHANNEL_ID || this.channels.TIER1_BIDDING_CHANNEL_ID,
      BID_WARS_CHANNEL_ID: process.env.BID_WARS_CHANNEL_ID || this.channels.BID_WARS_CHANNEL_ID,
    };
  }

  validateRequired() {
    const required = ['DISCORD_TOKEN', 'APPLICATION_ID', 'GUILD_ID', 'COMMISSIONER_ROLE_ID'];
    const missing = required.filter(key => !this.env[key]);
    
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
  }

  getApplicationId() {
    return this.env.APPLICATION_ID;
  }

  setChannel(channelType, channelId) {
    this.channels[channelType] = channelId;
    this.env[channelType] = channelId;
    saveConfig('channels', this.channels);
  }

  getChannel(channelType) {
    return this.env[channelType];
  }

  isTestMode() {
    return this.env.TEST_MODE;
  }

  getCommissionerRoleId() {
    return this.env.COMMISSIONER_ROLE_ID;
  }
}

module.exports = new Config();