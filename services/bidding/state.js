/**
 * Bidding State Management Service
 * 
 * Manages per-thread auction state tracking, persistence, and data integrity
 * for the comprehensive bidding enforcement system.
 */

const { loadData, saveData } = require('../storage');
const { v4: uuidv4 } = require('uuid');

// Auction state structure
const createDefaultAuctionState = () => ({
  id: uuidv4(),
  threadId: null,
  teamName: null,
  phase: 'WAITING_FOR_WINDOW',
  
  // Bidding data
  startingBid: 0,
  currentBid: 0,
  currentBidder: null,
  lastBidAt: null,
  bidHistory: [],
  
  // Timing data
  createdAt: Date.now(),
  lastUpdated: Date.now(),
  windowStarted: null,
  windowEnded: null,
  
  // Extension tracking
  dailyExtensions: {},
  totalExtensions: 0,
  
  // Sealed bidding
  sealedBiddingStarted: null,
  sealedBiddingEnds: null,
  sealedBidders: [],
  sealedBids: [],
  
  // Payment tracking
  winner: null,
  winningBid: 0,
  paymentDeadline: null,
  paymentReceived: false,
  paidBy: null,
  paidAmount: 0,
  paidAt: null,
  
  // Runner-up handling
  runnerUpOfferedTo: null,
  runnerUpOfferPrice: 0,
  runnerUpDeadline: null,
  
  // Lightning auction
  lightningStarted: null,
  lightningEnds: null,
  lightningParticipants: [],
  
  // Completion
  completedAt: null,
  completionReason: null,
  
  // Metadata
  participants: [],
  notificationsSent: {},
  adminActions: [],
  errorLog: []
});

class BiddingStateService {
  constructor() {
    this.states = new Map(); // In-memory cache
    this.persistedStates = loadData('bidding-states') || {}; // Persistent storage
    this.loadStatesFromStorage();
  }

  /**
   * Load all states from persistent storage into memory
   */
  loadStatesFromStorage() {
    for (const [threadId, state] of Object.entries(this.persistedStates)) {
      this.states.set(threadId, state);
    }
    console.log(`📊 Loaded ${this.states.size} auction states from storage`);
  }

  /**
   * Create new auction state for a thread
   */
  createAuctionState(threadId, options = {}) {
    const state = {
      ...createDefaultAuctionState(),
      threadId,
      ...options
    };
    
    this.states.set(threadId, state);
    this.saveToStorage();
    
    console.log(`🆕 Created auction state for thread ${threadId}`);
    return state;
  }

  /**
   * Get auction state for a thread
   */
  getAuctionState(threadId) {
    return this.states.get(threadId) || null;
  }

  /**
   * Update auction state
   */
  updateAuctionState(threadId, updates) {
    const currentState = this.states.get(threadId);
    if (!currentState) {
      console.error(`⚠️ Attempted to update non-existent auction state: ${threadId}`);
      return null;
    }

    const updatedState = {
      ...currentState,
      ...updates,
      lastUpdated: Date.now()
    };

    this.states.set(threadId, updatedState);
    this.saveToStorage();
    
    return updatedState;
  }

  /**
   * Save specific auction state (external interface)
   */
  saveAuctionState(threadId, state) {
    state.lastUpdated = Date.now();
    this.states.set(threadId, state);
    this.saveToStorage();
  }

  /**
   * Delete auction state
   */
  deleteAuctionState(threadId) {
    const existed = this.states.delete(threadId);
    if (existed) {
      this.saveToStorage();
      console.log(`🗑️ Deleted auction state for thread ${threadId}`);
    }
    return existed;
  }

  /**
   * Add bid to auction history
   */
  addBid(threadId, userId, amount, phase = null) {
    const state = this.states.get(threadId);
    if (!state) return null;

    const bid = {
      userId,
      amount,
      timestamp: Date.now(),
      phase: phase || state.phase,
      bidId: uuidv4()
    };

    // Update current bid info
    state.currentBid = amount;
    state.currentBidder = userId;
    state.lastBidAt = Date.now();
    
    // Add to history
    state.bidHistory = state.bidHistory || [];
    state.bidHistory.push(bid);
    
    // Add to participants if new
    if (!state.participants.includes(userId)) {
      state.participants.push(userId);
    }

    // Update state
    state.lastUpdated = Date.now();
    this.states.set(threadId, state);
    this.saveToStorage();

    console.log(`💰 Added bid to ${threadId}: ${userId} bid $${amount}`);
    return bid;
  }

  /**
   * Get bid history for a thread
   */
  getBidHistory(threadId, limit = null) {
    const state = this.states.get(threadId);
    if (!state || !state.bidHistory) return [];

    let history = [...state.bidHistory].reverse(); // Most recent first
    if (limit) {
      history = history.slice(0, limit);
    }
    
    return history;
  }

  /**
   * Get top bidders for a thread
   */
  getTopBidders(threadId, limit = 5) {
    const state = this.states.get(threadId);
    if (!state || !state.bidHistory) return [];

    // Group by user, keeping highest bid per user
    const userBids = new Map();
    for (const bid of state.bidHistory) {
      if (!userBids.has(bid.userId) || userBids.get(bid.userId).amount < bid.amount) {
        userBids.set(bid.userId, bid);
      }
    }
    
    return Array.from(userBids.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, limit)
      .map(bid => ({ userId: bid.userId, amount: bid.amount, timestamp: bid.timestamp }));
  }

  /**
   * Get participant count for a thread
   */
  getParticipantCount(threadId) {
    const state = this.states.get(threadId);
    return state ? state.participants.length : 0;
  }

  /**
   * Check if user is participating in auction
   */
  isUserParticipating(threadId, userId) {
    const state = this.states.get(threadId);
    return state ? state.participants.includes(userId) : false;
  }

  /**
   * Get user's highest bid in auction
   */
  getUserHighestBid(threadId, userId) {
    const state = this.states.get(threadId);
    if (!state || !state.bidHistory) return null;

    return state.bidHistory
      .filter(bid => bid.userId === userId)
      .reduce((highest, bid) => !highest || bid.amount > highest.amount ? bid : highest, null);
  }

  /**
   * Mark notification as sent
   */
  markNotificationSent(threadId, type, recipients = []) {
    const state = this.states.get(threadId);
    if (!state) return false;

    if (!state.notificationsSent) state.notificationsSent = {};
    if (!state.notificationsSent[type]) state.notificationsSent[type] = [];
    
    const notification = {
      timestamp: Date.now(),
      recipients: Array.isArray(recipients) ? recipients : [recipients]
    };
    
    state.notificationsSent[type].push(notification);
    state.lastUpdated = Date.now();
    
    this.states.set(threadId, state);
    this.saveToStorage();
    
    return true;
  }

  /**
   * Log admin action
   */
  logAdminAction(threadId, adminId, action, details = {}) {
    const state = this.states.get(threadId);
    if (!state) return false;

    if (!state.adminActions) state.adminActions = [];
    
    const actionLog = {
      timestamp: Date.now(),
      adminId,
      action,
      details,
      actionId: uuidv4()
    };
    
    state.adminActions.push(actionLog);
    state.lastUpdated = Date.now();
    
    this.states.set(threadId, state);
    this.saveToStorage();
    
    console.log(`👮 Admin action logged for ${threadId}: ${action} by ${adminId}`);
    return true;
  }

  /**
   * Log error
   */
  logError(threadId, error, context = {}) {
    const state = this.states.get(threadId);
    if (!state) return false;

    if (!state.errorLog) state.errorLog = [];
    
    const errorEntry = {
      timestamp: Date.now(),
      error: error.toString(),
      stack: error.stack,
      context,
      errorId: uuidv4()
    };
    
    state.errorLog.push(errorEntry);
    state.lastUpdated = Date.now();
    
    this.states.set(threadId, state);
    this.saveToStorage();
    
    console.error(`❌ Error logged for ${threadId}:`, error);
    return true;
  }

  /**
   * Get all active auctions
   */
  getActiveAuctions() {
    const activePhases = [
      'ACTIVE_BIDDING',
      'SOFT_CLOSE',
      'SEALED_BIDDING',
      'PAYMENT_PENDING',
      'RUNNERUP_OFFER',
      'LIGHTNING_AUCTION'
    ];
    
    return Array.from(this.states.entries())
      .filter(([threadId, state]) => activePhases.includes(state.phase))
      .map(([threadId, state]) => ({ threadId, ...state }));
  }

  /**
   * Get auctions by phase
   */
  getAuctionsByPhase(phase) {
    return Array.from(this.states.entries())
      .filter(([threadId, state]) => state.phase === phase)
      .map(([threadId, state]) => ({ threadId, ...state }));
  }

  /**
   * Get auctions by team name
   */
  getAuctionsByTeam(teamName) {
    return Array.from(this.states.entries())
      .filter(([threadId, state]) => state.teamName === teamName)
      .map(([threadId, state]) => ({ threadId, ...state }));
  }

  /**
   * Get user's active auctions
   */
  getUserActiveAuctions(userId) {
    return Array.from(this.states.entries())
      .filter(([threadId, state]) => {
        return state.participants.includes(userId) && 
               !['COMPLETED', 'FAILED'].includes(state.phase);
      })
      .map(([threadId, state]) => ({ threadId, ...state }));
  }

  /**
   * Update phase for auction
   */
  updatePhase(threadId, newPhase, metadata = {}) {
    const state = this.states.get(threadId);
    if (!state) return false;

    const oldPhase = state.phase;
    state.phase = newPhase;
    state.lastUpdated = Date.now();
    
    // Add phase transition to admin log
    if (!state.phaseHistory) state.phaseHistory = [];
    state.phaseHistory.push({
      from: oldPhase,
      to: newPhase,
      timestamp: Date.now(),
      metadata
    });

    this.states.set(threadId, state);
    this.saveToStorage();
    
    console.log(`🔄 Phase updated for ${threadId}: ${oldPhase} → ${newPhase}`);
    return true;
  }

  /**
   * Get auction statistics
   */
  getAuctionStats(threadId) {
    const state = this.states.get(threadId);
    if (!state) return null;

    const now = Date.now();
    const bidHistory = state.bidHistory || [];
    
    return {
      // Basic stats
      threadId,
      phase: state.phase,
      participantCount: state.participants.length,
      totalBids: bidHistory.length,
      
      // Bid stats
      currentBid: state.currentBid,
      startingBid: state.startingBid,
      bidIncrease: state.currentBid - (state.startingBid || 0),
      averageBid: bidHistory.length > 0 ? 
        bidHistory.reduce((sum, bid) => sum + bid.amount, 0) / bidHistory.length : 0,
      
      // Time stats
      duration: state.createdAt ? now - state.createdAt : 0,
      timeSinceLastBid: state.lastBidAt ? now - state.lastBidAt : 0,
      
      // Extension stats
      totalExtensions: state.totalExtensions || 0,
      dailyExtensions: state.dailyExtensions || {},
      
      // Completion stats
      isCompleted: ['COMPLETED', 'FAILED'].includes(state.phase),
      completedAt: state.completedAt,
      winner: state.winner,
      winningBid: state.winningBid,
      
      // Error stats
      errorCount: state.errorLog ? state.errorLog.length : 0,
      adminActionCount: state.adminActions ? state.adminActions.length : 0
    };
  }

  /**
   * Get global statistics across all auctions
   */
  getGlobalStats() {
    const states = Array.from(this.states.values());
    const now = Date.now();
    
    const activeStates = states.filter(s => !['COMPLETED', 'FAILED'].includes(s.phase));
    const completedStates = states.filter(s => s.phase === 'COMPLETED');
    const failedStates = states.filter(s => s.phase === 'FAILED');
    
    const totalBids = states.reduce((sum, state) => 
      sum + (state.bidHistory ? state.bidHistory.length : 0), 0);
    
    const totalRevenue = completedStates.reduce((sum, state) => 
      sum + (state.winningBid || 0), 0);
    
    return {
      // Auction counts
      totalAuctions: states.length,
      activeAuctions: activeStates.length,
      completedAuctions: completedStates.length,
      failedAuctions: failedStates.length,
      
      // Bid statistics
      totalBids,
      averageBidsPerAuction: states.length > 0 ? totalBids / states.length : 0,
      
      // Revenue statistics
      totalRevenue,
      averageWinningBid: completedStates.length > 0 ? 
        totalRevenue / completedStates.length : 0,
      
      // Participation stats
      uniqueParticipants: new Set(states.flatMap(s => s.participants || [])).size,
      
      // Phase distribution
      phaseDistribution: states.reduce((dist, state) => {
        dist[state.phase] = (dist[state.phase] || 0) + 1;
        return dist;
      }, {}),
      
      // Time stats
      oldestActiveAuction: activeStates.length > 0 ? 
        Math.min(...activeStates.map(s => s.createdAt)) : null,
      newestAuction: states.length > 0 ? 
        Math.max(...states.map(s => s.createdAt)) : null
    };
  }

  /**
   * Save all states to persistent storage
   */
  saveToStorage() {
    const stateObject = {};
    for (const [threadId, state] of this.states.entries()) {
      stateObject[threadId] = state;
    }
    
    this.persistedStates = stateObject;
    saveData('bidding-states', stateObject);
  }

  /**
   * Cleanup old completed auctions
   */
  cleanup(maxAge = 7 * 24 * 60 * 60 * 1000) { // 7 days default
    const cutoffTime = Date.now() - maxAge;
    let cleanedCount = 0;
    
    for (const [threadId, state] of this.states.entries()) {
      if (['COMPLETED', 'FAILED'].includes(state.phase) && 
          state.completedAt && state.completedAt < cutoffTime) {
        this.states.delete(threadId);
        cleanedCount++;
      }
    }
    
    if (cleanedCount > 0) {
      this.saveToStorage();
      console.log(`🧹 Cleaned up ${cleanedCount} old auction states`);
    }
    
    return cleanedCount;
  }

  /**
   * Export auction data for analysis
   */
  exportAuctionData(threadIds = null) {
    const states = threadIds ? 
      threadIds.map(id => [id, this.states.get(id)]).filter(([id, state]) => state) :
      Array.from(this.states.entries());
    
    return states.map(([threadId, state]) => ({
      threadId,
      phase: state.phase,
      teamName: state.teamName,
      participantCount: state.participants ? state.participants.length : 0,
      bidCount: state.bidHistory ? state.bidHistory.length : 0,
      winningBid: state.winningBid || 0,
      winner: state.winner,
      createdAt: state.createdAt,
      completedAt: state.completedAt,
      duration: state.completedAt ? state.completedAt - state.createdAt : null,
      extensions: state.totalExtensions || 0,
      paymentReceived: state.paymentReceived || false
    }));
  }

  /**
   * Validate auction state integrity
   */
  validateState(threadId) {
    const state = this.states.get(threadId);
    if (!state) return { valid: false, errors: ['State not found'] };

    const errors = [];
    
    // Basic structure validation
    if (!state.threadId) errors.push('Missing threadId');
    if (!state.phase) errors.push('Missing phase');
    if (!state.createdAt) errors.push('Missing createdAt');
    
    // Bidding validation
    if (state.currentBid < 0) errors.push('Negative current bid');
    if (state.bidHistory && state.bidHistory.some(bid => bid.amount < 0)) {
      errors.push('Negative bid in history');
    }
    
    // Phase-specific validation
    switch (state.phase) {
      case 'COMPLETED':
        if (!state.winner) errors.push('Completed auction missing winner');
        if (!state.winningBid) errors.push('Completed auction missing winning bid');
        break;
        
      case 'PAYMENT_PENDING':
        if (!state.winner) errors.push('Payment pending but no winner set');
        if (!state.paymentDeadline) errors.push('Payment pending but no deadline');
        break;
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }
}

module.exports = new BiddingStateService();