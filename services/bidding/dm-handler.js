/**
 * DM Handler for Sealed Bid Responses
 * 
 * Processes direct messages for sealed bid submissions during the sealed bidding phase.
 */

const biddingEnforcement = require('./enforcement');
const biddingState = require('./state');

class DMHandler {
  /**
   * Process incoming DM for potential sealed bid response
   */
  async processDM(message) {
    // Only process DMs to the bot
    if (message.guild || message.author.bot) return false;
    
    const userId = message.author.id;
    const content = message.content.trim();
    
    // Check if this looks like a bid amount (just numbers or numbers with $ sign)
    const bidMatch = content.match(/^\$?(\d+)$/);
    if (!bidMatch) return false;
    
    const bidAmount = parseInt(bidMatch[1]);
    if (isNaN(bidAmount) || bidAmount <= 0) return false;
    
    // Check if user has any active sealed bidding phases
    const activeAuctions = biddingState.getActiveAuctions();
    const sealedAuctions = activeAuctions.filter(auction => 
      auction.phase === 'SEALED_BIDDING' && 
      auction.sealedBidders && 
      auction.sealedBidders.includes(userId)
    );
    
    if (sealedAuctions.length === 0) {
      await message.reply({
        content: '❌ You don\'t have any active sealed bid requests, or this auction has ended.'
      });
      return true;
    }
    
    if (sealedAuctions.length > 1) {
      // Multiple sealed auctions - ask for clarification
      const auctionList = sealedAuctions.map((auction, index) => 
        `${index + 1}. ${auction.teamName || 'Unknown Team'} (<#${auction.threadId}>)`
      ).join('\n');
      
      await message.reply({
        content: `You have multiple active sealed bid requests. Please reply with:\n\n` +
                `**Format:** \`<auction number> <bid amount>\`\n\n` +
                `**Active Auctions:**\n${auctionList}\n\n` +
                `**Example:** \`1 ${bidAmount}\` to bid $${bidAmount} on auction #1`
      });
      return true;
    }
    
    const auction = sealedAuctions[0];
    const threadId = auction.threadId;
    
    // Validate bid amount meets minimum requirements
    const minBid = auction.currentBid + biddingEnforcement.config.minIncrement;
    if (bidAmount < minBid) {
      await message.reply({
        content: `❌ **Bid too low**\n\n` +
                `Your sealed bid must be at least $${minBid} (current bid $${auction.currentBid} + $${biddingEnforcement.config.minIncrement} minimum increment).\n\n` +
                `Please submit a higher amount.`
      });
      return true;
    }
    
    // Process the sealed bid
    biddingEnforcement.processSealedBidResponse(userId, threadId, bidAmount);
    
    await message.reply({
      content: `✅ **Sealed bid received!**\n\n` +
              `**Team:** ${auction.teamName || 'Unknown Team'}\n` +
              `**Your sealed bid:** $${bidAmount}\n` +
              `**Thread:** <#${threadId}>\n\n` +
              `Your bid is now sealed and will be revealed when the bidding period ends. ` +
              `You cannot change this bid once submitted.\n\n` +
              `Results will be posted to the auction thread when all bids are collected.`
    });
    
    console.log(`🔒 Sealed bid processed: ${userId} bid $${bidAmount} for thread ${threadId}`);
    
    return true;
  }
  
  /**
   * Process DM with auction number format for multiple auctions
   */
  async processMultiAuctionDM(message) {
    const userId = message.author.id;
    const content = message.content.trim();
    
    // Check for format: "<number> <bid amount>"
    const multiMatch = content.match(/^(\d+)\s+\$?(\d+)$/);
    if (!multiMatch) return false;
    
    const auctionNumber = parseInt(multiMatch[1]);
    const bidAmount = parseInt(multiMatch[2]);
    
    if (isNaN(auctionNumber) || isNaN(bidAmount) || auctionNumber <= 0 || bidAmount <= 0) {
      return false;
    }
    
    // Get user's active sealed auctions
    const activeAuctions = biddingState.getActiveAuctions();
    const sealedAuctions = activeAuctions.filter(auction => 
      auction.phase === 'SEALED_BIDDING' && 
      auction.sealedBidders && 
      auction.sealedBidders.includes(userId)
    );
    
    if (sealedAuctions.length === 0) {
      await message.reply({
        content: '❌ You don\'t have any active sealed bid requests.'
      });
      return true;
    }
    
    if (auctionNumber > sealedAuctions.length) {
      await message.reply({
        content: `❌ Invalid auction number. You have ${sealedAuctions.length} active sealed bid request${sealedAuctions.length === 1 ? '' : 's'}.`
      });
      return true;
    }
    
    const auction = sealedAuctions[auctionNumber - 1];
    const threadId = auction.threadId;
    
    // Validate bid amount
    const minBid = auction.currentBid + biddingEnforcement.config.minIncrement;
    if (bidAmount < minBid) {
      await message.reply({
        content: `❌ **Bid too low for ${auction.teamName || 'Unknown Team'}**\n\n` +
                `Your sealed bid must be at least $${minBid}.\n\n` +
                `Please submit: \`${auctionNumber} <amount>\` with a higher amount.`
      });
      return true;
    }
    
    // Process the sealed bid
    biddingEnforcement.processSealedBidResponse(userId, threadId, bidAmount);
    
    await message.reply({
      content: `✅ **Sealed bid received!**\n\n` +
              `**Auction #${auctionNumber}:** ${auction.teamName || 'Unknown Team'}\n` +
              `**Your sealed bid:** $${bidAmount}\n` +
              `**Thread:** <#${threadId}>\n\n` +
              `Your bid is sealed and will be revealed when the period ends.`
    });
    
    console.log(`🔒 Multi-auction sealed bid processed: ${userId} bid $${bidAmount} for auction #${auctionNumber} (thread ${threadId})`);
    
    return true;
  }
  
  /**
   * Main handler function to be called from message event
   */
  async handleMessage(message) {
    if (message.guild || message.author.bot) return false;
    
    // Try multi-auction format first
    if (await this.processMultiAuctionDM(message)) return true;
    
    // Try single auction format
    if (await this.processDM(message)) return true;
    
    return false;
  }
}

module.exports = new DMHandler();