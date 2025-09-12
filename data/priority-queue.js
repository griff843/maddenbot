const { TransactionManager, TRANSACTION_STATUS } = require('./transaction-manager.js');
const { TrustManager, TRUST_LEVELS } = require('./trust-manager.js');

class PriorityQueue {
  constructor() {
    this.transactionManager = new TransactionManager();
    this.trustManager = new TrustManager();
  }

  /**
   * Calculate priority score for a transaction
   * Higher score = higher priority
   */
  async calculatePriorityScore(transaction) {
    let score = 0;
    
    // Base score from transaction value (0-100 points)
    const valueScore = Math.min(100, transaction.price * 2);
    score += valueScore;
    
    // Trust level bonus (0-50 points)
    const trustLevel = await this.trustManager.calculateTrustLevel(transaction.userId);
    const trustBonus = {
      [TRUST_LEVELS.NEW]: 0,
      [TRUST_LEVELS.TRUSTED]: 25,
      [TRUST_LEVELS.VIP]: 50
    };
    score += trustBonus[trustLevel] || 0;
    
    // Time-based urgency bonus (0-30 points)
    const now = Date.now();
    const created = new Date(transaction.createdAt).getTime();
    const ageHours = (now - created) / (1000 * 60 * 60);
    
    if (ageHours > 12) score += 30; // Very old
    else if (ageHours > 6) score += 20; // Old
    else if (ageHours > 2) score += 10; // Getting old
    
    // Status-specific bonuses
    if (transaction.status === TRANSACTION_STATUS.PAYMENT_SUBMITTED) {
      score += 40; // Ready to verify
    } else if (transaction.status === TRANSACTION_STATUS.PAYMENT_VERIFIED) {
      score += 60; // Ready to implement
    }
    
    // High-value transaction bonus ($50+)
    if (transaction.price >= 50) {
      score += 25;
    }
    
    // Auto-approval eligible gets slight penalty (can be processed automatically)
    if (transaction.autoApprovalEligible) {
      score -= 5;
    }
    
    return Math.round(score);
  }

  /**
   * Get transactions sorted by priority (highest first)
   */
  async getPriorityQueue(statusFilter = null) {
    const transactions = await this.transactionManager.getTransactions();
    
    // Filter by status if specified
    let filteredTransactions = transactions;
    if (statusFilter) {
      if (Array.isArray(statusFilter)) {
        filteredTransactions = transactions.filter(t => statusFilter.includes(t.status));
      } else {
        filteredTransactions = transactions.filter(t => t.status === statusFilter);
      }
    }
    
    // Calculate priority scores
    const transactionsWithPriority = [];
    for (const transaction of filteredTransactions) {
      const priorityScore = await this.calculatePriorityScore(transaction);
      const trustLevel = await this.trustManager.calculateTrustLevel(transaction.userId);
      const hasPriorityAccess = await this.trustManager.hasPriorityQueue(transaction.userId);
      
      transactionsWithPriority.push({
        ...transaction,
        priorityScore,
        trustLevel,
        hasPriorityAccess
      });
    }
    
    // Sort by priority score (highest first)
    return transactionsWithPriority.sort((a, b) => {
      // VIP priority queue gets absolute priority
      if (a.hasPriorityAccess && !b.hasPriorityAccess) return -1;
      if (!a.hasPriorityAccess && b.hasPriorityAccess) return 1;
      
      // Then by priority score
      return b.priorityScore - a.priorityScore;
    });
  }

  /**
   * Get high-priority transactions requiring immediate attention
   */
  async getHighPriorityTransactions(minScore = 150) {
    const allQueued = await this.getPriorityQueue([
      TRANSACTION_STATUS.PENDING,
      TRANSACTION_STATUS.PAYMENT_SUBMITTED,
      TRANSACTION_STATUS.PAYMENT_VERIFIED,
      TRANSACTION_STATUS.IMPLEMENTING
    ]);
    
    return allQueued.filter(t => t.priorityScore >= minScore);
  }

  /**
   * Get next batch of transactions for processing
   */
  async getNextBatch(batchSize = 10, statusFilter = null) {
    const priorityQueue = await this.getPriorityQueue(statusFilter);
    return priorityQueue.slice(0, batchSize);
  }

  /**
   * Get priority queue statistics
   */
  async getQueueStats() {
    const allTransactions = await this.getPriorityQueue([
      TRANSACTION_STATUS.PENDING,
      TRANSACTION_STATUS.PAYMENT_SUBMITTED,
      TRANSACTION_STATUS.PAYMENT_VERIFIED,
      TRANSACTION_STATUS.IMPLEMENTING
    ]);
    
    const stats = {
      total: allTransactions.length,
      averageScore: 0,
      highPriority: 0,
      mediumPriority: 0,
      lowPriority: 0,
      vipCount: 0,
      trustedCount: 0,
      newPlayerCount: 0,
      autoApprovalEligible: 0
    };
    
    if (allTransactions.length > 0) {
      stats.averageScore = Math.round(
        allTransactions.reduce((sum, t) => sum + t.priorityScore, 0) / allTransactions.length
      );
      
      allTransactions.forEach(transaction => {
        // Priority categories
        if (transaction.priorityScore >= 150) stats.highPriority++;
        else if (transaction.priorityScore >= 100) stats.mediumPriority++;
        else stats.lowPriority++;
        
        // Trust levels
        if (transaction.trustLevel === TRUST_LEVELS.VIP) stats.vipCount++;
        else if (transaction.trustLevel === TRUST_LEVELS.TRUSTED) stats.trustedCount++;
        else stats.newPlayerCount++;
        
        // Auto-approval eligible
        if (transaction.autoApprovalEligible) stats.autoApprovalEligible++;
      });
    }
    
    return stats;
  }

  /**
   * Get formatted priority indicator for display
   */
  getPriorityIndicator(priorityScore) {
    if (priorityScore >= 200) return '🔥 CRITICAL';
    if (priorityScore >= 150) return '🚨 HIGH';
    if (priorityScore >= 100) return '⚠️ MEDIUM';
    if (priorityScore >= 50) return '📝 NORMAL';
    return '⏳ LOW';
  }

  /**
   * Format transaction for priority display
   */
  formatTransactionForPriorityDisplay(transaction) {
    const priorityIndicator = this.getPriorityIndicator(transaction.priorityScore);
    const trustDisplay = this.trustManager.getTrustLevelDisplay(transaction.trustLevel);
    
    return {
      ...transaction,
      priorityIndicator,
      trustEmoji: trustDisplay.emoji,
      trustName: trustDisplay.name,
      priorityAccess: transaction.hasPriorityAccess ? '🚀' : '',
      autoApprovalStatus: transaction.autoApprovalEligible ? '🤖' : '',
      urgencyLevel: this.getUrgencyLevel(transaction.priorityScore)
    };
  }

  /**
   * Get urgency level for scheduling
   */
  getUrgencyLevel(priorityScore) {
    if (priorityScore >= 200) return 'CRITICAL';
    if (priorityScore >= 150) return 'HIGH';
    if (priorityScore >= 100) return 'MEDIUM';
    if (priorityScore >= 50) return 'NORMAL';
    return 'LOW';
  }

  /**
   * Get recommended processing order for commissioners
   */
  async getRecommendedProcessingOrder() {
    const pendingPayments = await this.getPriorityQueue(TRANSACTION_STATUS.PAYMENT_SUBMITTED);
    const pendingImplementations = await this.getPriorityQueue([
      TRANSACTION_STATUS.PAYMENT_VERIFIED,
      TRANSACTION_STATUS.IMPLEMENTING
    ]);
    
    const recommendations = [];
    
    // Critical payment verifications first
    const criticalPayments = pendingPayments.filter(t => t.priorityScore >= 200);
    if (criticalPayments.length > 0) {
      recommendations.push({
        action: 'VERIFY_PAYMENTS',
        priority: 'CRITICAL',
        count: criticalPayments.length,
        transactions: criticalPayments.slice(0, 5),
        description: 'Critical payment verifications requiring immediate attention'
      });
    }
    
    // High-priority implementations
    const highPriorityImpls = pendingImplementations.filter(t => t.priorityScore >= 150);
    if (highPriorityImpls.length > 0) {
      recommendations.push({
        action: 'IMPLEMENT',
        priority: 'HIGH',
        count: highPriorityImpls.length,
        transactions: highPriorityImpls.slice(0, 5),
        description: 'High-value transactions ready for implementation'
      });
    }
    
    // Auto-approval candidates
    const autoApprovalCandidates = await this.transactionManager.getAutoApprovalEligible();
    if (autoApprovalCandidates.length > 0) {
      recommendations.push({
        action: 'AUTO_APPROVE',
        priority: 'MEDIUM',
        count: autoApprovalCandidates.length,
        transactions: autoApprovalCandidates.slice(0, 5),
        description: 'Trusted player transactions ready for auto-approval'
      });
    }
    
    return recommendations.sort((a, b) => {
      const priorities = { 'CRITICAL': 3, 'HIGH': 2, 'MEDIUM': 1, 'LOW': 0 };
      return priorities[b.priority] - priorities[a.priority];
    });
  }
}

module.exports = {
  PriorityQueue
};