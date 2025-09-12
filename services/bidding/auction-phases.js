/**
 * Auction Phase Management
 * Handles different phases of bidding auctions
 */

// Auction phases
const AUCTION_PHASE = {
  WAITING_FOR_WINDOW: 'WAITING_FOR_WINDOW',
  ACTIVE_BIDDING: 'ACTIVE_BIDDING',
  SOFT_CLOSE: 'SOFT_CLOSE',
  CARRIED_OVER: 'CARRIED_OVER',
  SEALED_BIDDING: 'SEALED_BIDDING',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  RUNNERUP_OFFER: 'RUNNERUP_OFFER',
  LIGHTNING_AUCTION: 'LIGHTNING_AUCTION',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED'
};

class AuctionPhaseManager {
  /**
   * Get phase color for embeds
   */
  static getPhaseColor(phase) {
    switch (phase) {
      case AUCTION_PHASE.ACTIVE_BIDDING: return 0x00FF00;
      case AUCTION_PHASE.SOFT_CLOSE: return 0xFF8800;
      case AUCTION_PHASE.SEALED_BIDDING: return 0x8800FF;
      case AUCTION_PHASE.PAYMENT_PENDING: return 0x0088FF;
      case AUCTION_PHASE.COMPLETED: return 0x888888;
      default: return 0x666666;
    }
  }
  
  /**
   * Get phase description
   */
  static getPhaseDescription(phase, state) {
    switch (phase) {
      case AUCTION_PHASE.WAITING_FOR_WINDOW: 
        return '🕐 Waiting for bidding window to open';
      case AUCTION_PHASE.ACTIVE_BIDDING: 
        return '🔥 Bidding is active! Place your bids now!';
      case AUCTION_PHASE.SOFT_CLOSE: 
        return '⚠️ Final minutes! Bids may extend the window.';
      case AUCTION_PHASE.CARRIED_OVER: 
        return '📅 Carried over to next bidding window';
      case AUCTION_PHASE.SEALED_BIDDING: 
        return '🔒 Sealed bidding phase - DMs sent to top bidders';
      case AUCTION_PHASE.PAYMENT_PENDING: 
        return `💳 Payment pending from winner <@${state.winner}>`;
      case AUCTION_PHASE.RUNNERUP_OFFER: 
        return `🥈 Offer extended to runner-up <@${state.runnerUpOfferedTo}>`;
      case AUCTION_PHASE.LIGHTNING_AUCTION: 
        return '⚡ Lightning auction! Quick bidding round for runner-ups!';
      case AUCTION_PHASE.COMPLETED: 
        return `✅ Auction completed! Winner: <@${state.winner}> for $${state.winningBid}`;
      case AUCTION_PHASE.FAILED: 
        return '❌ Auction failed to resolve';
      default: 
        return 'Unknown auction phase';
    }
  }
  
  /**
   * Get phase footer text
   */
  static getPhaseFooter(phase) {
    switch (phase) {
      case AUCTION_PHASE.ACTIVE_BIDDING: 
        return 'Use /bid place <amount> to bid';
      case AUCTION_PHASE.SOFT_CLOSE: 
        return 'Final chance to bid!';
      case AUCTION_PHASE.SEALED_BIDDING: 
        return 'Check your DMs for sealed bid instructions';
      case AUCTION_PHASE.LIGHTNING_AUCTION: 
        return 'Quick lightning round - bid fast!';
      default: 
        return 'Powered by Comprehensive Bidding System';
    }
  }
  
  /**
   * Check if phase allows new bids
   */
  static canPlaceBids(phase) {
    return [
      AUCTION_PHASE.ACTIVE_BIDDING,
      AUCTION_PHASE.SOFT_CLOSE,
      AUCTION_PHASE.LIGHTNING_AUCTION
    ].includes(phase);
  }
  
  /**
   * Check if phase is active/ongoing
   */
  static isActivePhase(phase) {
    return [
      AUCTION_PHASE.ACTIVE_BIDDING,
      AUCTION_PHASE.SOFT_CLOSE,
      AUCTION_PHASE.SEALED_BIDDING,
      AUCTION_PHASE.LIGHTNING_AUCTION
    ].includes(phase);
  }
  
  /**
   * Check if phase is completed
   */
  static isCompletedPhase(phase) {
    return [
      AUCTION_PHASE.COMPLETED,
      AUCTION_PHASE.FAILED
    ].includes(phase);
  }
  
  /**
   * Get next logical phase
   */
  static getNextPhase(currentPhase, context = {}) {
    switch (currentPhase) {
      case AUCTION_PHASE.WAITING_FOR_WINDOW:
        return AUCTION_PHASE.ACTIVE_BIDDING;
        
      case AUCTION_PHASE.ACTIVE_BIDDING:
        if (context.nearWindowEnd) {
          return AUCTION_PHASE.SOFT_CLOSE;
        }
        return currentPhase;
        
      case AUCTION_PHASE.SOFT_CLOSE:
        if (context.maxExtensionsReached) {
          return AUCTION_PHASE.CARRIED_OVER;
        }
        if (context.windowEnded) {
          return AUCTION_PHASE.SEALED_BIDDING;
        }
        return currentPhase;
        
      case AUCTION_PHASE.SEALED_BIDDING:
        return AUCTION_PHASE.PAYMENT_PENDING;
        
      case AUCTION_PHASE.PAYMENT_PENDING:
        if (context.paymentReceived) {
          return AUCTION_PHASE.COMPLETED;
        }
        if (context.paymentTimeout) {
          return context.hasRunnerUps ? AUCTION_PHASE.RUNNERUP_OFFER : AUCTION_PHASE.FAILED;
        }
        return currentPhase;
        
      case AUCTION_PHASE.RUNNERUP_OFFER:
        if (context.runnerUpAccepted) {
          return AUCTION_PHASE.COMPLETED;
        }
        if (context.runnerUpTimeout) {
          return AUCTION_PHASE.FAILED;
        }
        return currentPhase;
        
      case AUCTION_PHASE.LIGHTNING_AUCTION:
        return AUCTION_PHASE.PAYMENT_PENDING;
        
      case AUCTION_PHASE.CARRIED_OVER:
        return AUCTION_PHASE.ACTIVE_BIDDING;
        
      default:
        return currentPhase;
    }
  }
}

module.exports = { AUCTION_PHASE, AuctionPhaseManager };