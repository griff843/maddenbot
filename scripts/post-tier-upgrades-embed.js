/**
 * Script to post tier upgrades embed to dev shop channel
 * Shows what upgrades are available for each tier
 */

require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const { DevShopService } = require('../data/devshop');
const config = require('../config');

const devShop = new DevShopService();

// Create Discord client
const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

async function createTierUpgradesEmbed() {
  const tiers = ['T1', 'T2', 'T3', 'T4'];
  
  const embed = new EmbedBuilder()
    .setTitle('🏪 Dev Shop - Tier Upgrade Allowances')
    .setDescription('**What upgrades are available for each tier before bidding**\n\n*Prices are in dollars ($)*')
    .setColor(0x00FF00)
    .setFooter({ text: 'Use /shop view to see your specific allowances • Updated for current season' })
    .setTimestamp();

  // Add field for each tier
  for (const tier of tiers) {
    const items = devShop.getItemsForTier(tier);
    let tierContent = '';
    
    for (const item of items) {
      let allowanceText = '';
      
      if (item.allow && item.allow[tier]) {
        const quantity = item.allow[tier];
        const unit = item.unitLabel || 'item';
        allowanceText = `$${item.price} ea. - Max ${quantity} ${unit}${quantity > 1 ? 's' : ''}`;
      } else if (item.perTeamPerSeason) {
        allowanceText = `$${item.price} ea. - ${item.perTeamPerSeason} per team max`;
      } else if (item.perTeamSeasonMaxPlayersAffected) {
        allowanceText = `$${item.price} ea. - ${item.perTeamSeasonMaxPlayersAffected} players max`;
      } else {
        allowanceText = `$${item.price} ea.`;
      }
      
      tierContent += `• **${item.label}** - *(${allowanceText})*\n`;
    }
    
    if (tierContent === '') {
      tierContent = '*No upgrades available for this tier*';
    }
    
    embed.addFields({
      name: `# **${tier} TIER TEAMS**`,
      value: tierContent,
      inline: false
    });
  }

  // Add special notes
  embed.addFields({
    name: '📋 Important Notes',
    value: 
      '• **QB Package** is limited to 1 per team per season\n' +
      '• **+3 Speed** affects maximum 2 players per team\n' +
      '• **Age Reduction** bank: 20 years total per team per season\n' +
      '• **Age Reduction** cannot reduce players below age 24\n' +
      '• Higher tiers get more allowances for most upgrades\n' +
      '• Use `/shop buy-all` for 25% discount on all tier items',
    inline: false
  });

  return embed;
}

async function postEmbed() {
  try {
    console.log('🤖 Connecting to Discord...');
    await client.login(process.env.DISCORD_TOKEN);
    
    console.log('✅ Connected! Getting channel...');
    const channelId = config.getChannel('DEV_SHOP_CHANNEL_ID');
    console.log('📍 Looking for channel ID:', channelId);
    
    // Try to fetch the channel if not in cache
    let channel = client.channels.cache.get(channelId);
    if (!channel) {
      console.log('🔍 Channel not in cache, trying to fetch...');
      try {
        channel = await client.channels.fetch(channelId);
      } catch (error) {
        console.error('❌ Dev shop channel not found. Channel ID:', channelId);
        console.error('Error:', error.message);
        console.log('💡 Please verify the DEV_SHOP_CHANNEL_ID in your .env file');
        process.exit(1);
      }
    }
    
    console.log(`📤 Posting tier upgrades embed to #${channel.name}...`);
    const embed = await createTierUpgradesEmbed();
    
    await channel.send({ embeds: [embed] });
    
    console.log('✅ Tier upgrades embed posted successfully!');
    process.exit(0);
    
  } catch (error) {
    console.error('❌ Error posting embed:', error);
    process.exit(1);
  }
}

// Handle process exit
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down...');
  client.destroy();
  process.exit(0);
});

// Run the script
postEmbed();