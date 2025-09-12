const { TransactionManager, TRANSACTION_STATUS } = require('./transaction-manager.js');

// SLA Targets (in milliseconds)
const SLA_TARGETS = {
  PAYMENT_VERIFICATION: 2 * 60 * 60 * 1000, // 2 hours
  IMPLEMENTATION: 24 * 60 * 60 * 1000,       // 24 hours
  HIGH_VALUE_PAYMENT: 1 * 60 * 60 * 1000,   // 1 hour for high-value ($50+)
  HIGH_VALUE_IMPLEMENTATION: 12 * 60 * 60 * 1000 // 12 hours for high-value
};

class SLAManager {
  constructor() {
    this.transactionManager = new TransactionManager();
    this.escalationCache = new Map(); // Prevent duplicate notifications
  }

  /**
   * Check if transaction is overdue based on SLA targets
   */
  isTransactionOverdue(transaction) {
    const now = Date.now();
    const createdTime = new Date(transaction.createdAt).getTime();
    const lastUpdated = new Date(transaction.updatedAt).getTime();
    
    const isHighValue = transaction.price >= 50;
    
    switch (transaction.status) {
      case TRANSACTION_STATUS.PAYMENT_SUBMITTED:
        const paymentSLA = isHighValue ? SLA_TARGETS.HIGH_VALUE_PAYMENT : SLA_TARGETS.PAYMENT_VERIFICATION;
        const paymentSubmissionTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_SUBMITTED);
        return (now - paymentSubmissionTime) > paymentSLA;
        
      case TRANSACTION_STATUS.PAYMENT_VERIFIED:
      case TRANSACTION_STATUS.IMPLEMENTING:
        const implSLA = isHighValue ? SLA_TARGETS.HIGH_VALUE_IMPLEMENTATION : SLA_TARGETS.IMPLEMENTATION;
        const verificationTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_VERIFIED);
        return (now - verificationTime) > implSLA;
        
      default:
        return false;
    }
  }

  /**
   * Get timestamp when transaction reached a specific status
   */
  getStatusTimestamp(transaction, targetStatus) {
    const statusEntry = transaction.statusHistory?.find(entry => entry.status === targetStatus);
    return statusEntry ? new Date(statusEntry.timestamp).getTime() : new Date(transaction.createdAt).getTime();
  }

  /**
   * Calculate time remaining until SLA breach
   */
  getTimeToSLABreach(transaction) {
    const now = Date.now();
    const isHighValue = transaction.price >= 50;
    
    let targetTime;
    let slaWindow;
    
    switch (transaction.status) {
      case TRANSACTION_STATUS.PAYMENT_SUBMITTED:
        const paymentSubmissionTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_SUBMITTED);
        slaWindow = isHighValue ? SLA_TARGETS.HIGH_VALUE_PAYMENT : SLA_TARGETS.PAYMENT_VERIFICATION;
        targetTime = paymentSubmissionTime + slaWindow;
        break;
        
      case TRANSACTION_STATUS.PAYMENT_VERIFIED:
      case TRANSACTION_STATUS.IMPLEMENTING:
        const verificationTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_VERIFIED);
        slaWindow = isHighValue ? SLA_TARGETS.HIGH_VALUE_IMPLEMENTATION : SLA_TARGETS.IMPLEMENTATION;
        targetTime = verificationTime + slaWindow;
        break;
        
      default:
        return null;
    }
    
    const timeRemaining = targetTime - now;
    return timeRemaining > 0 ? timeRemaining : 0;
  }

  /**
   * Get human-readable time until SLA breach
   */
  formatTimeToSLA(transaction) {
    const timeRemaining = this.getTimeToSLABreach(transaction);
    if (timeRemaining === null) return 'N/A';
    if (timeRemaining <= 0) return '⚠️ OVERDUE';
    
    const hours = Math.floor(timeRemaining / (60 * 60 * 1000));
    const minutes = Math.floor((timeRemaining % (60 * 60 * 1000)) / (60 * 1000));
    
    if (hours >= 1) {
      return `${hours}h ${minutes}m`;
    } else {
      return `${minutes}m`;
    }
  }

  /**
   * Get SLA status indicator
   */
  getSLAStatusIndicator(transaction) {
    if (this.isTransactionOverdue(transaction)) {
      return '🔴 OVERDUE';
    }
    
    const timeRemaining = this.getTimeToSLABreach(transaction);
    if (timeRemaining === null) return '✅ ON TIME';
    
    const warningThreshold = 30 * 60 * 1000; // 30 minutes
    
    if (timeRemaining <= warningThreshold) {
      return '🟡 WARNING';
    }
    
    return '🟢 ON TIME';
  }

  /**
   * Get all overdue transactions
   */
  async getOverdueTransactions() {
    const activeTransactions = await this.transactionManager.getTransactions();
    return activeTransactions.filter(transaction => 
      [TRANSACTION_STATUS.PAYMENT_SUBMITTED, TRANSACTION_STATUS.PAYMENT_VERIFIED, TRANSACTION_STATUS.IMPLEMENTING]
        .includes(transaction.status) && this.isTransactionOverdue(transaction)
    );
  }

  /**
   * Get transactions approaching SLA breach (within 1 hour)
   */
  async getTransactionsAtRisk() {
    const activeTransactions = await this.transactionManager.getTransactions();
    const warningThreshold = 60 * 60 * 1000; // 1 hour
    
    return activeTransactions.filter(transaction => {
      if (![TRANSACTION_STATUS.PAYMENT_SUBMITTED, TRANSACTION_STATUS.PAYMENT_VERIFIED, TRANSACTION_STATUS.IMPLEMENTING]
          .includes(transaction.status)) {
        return false;
      }
      
      const timeRemaining = this.getTimeToSLABreach(transaction);
      return timeRemaining !== null && timeRemaining > 0 && timeRemaining <= warningThreshold;
    });
  }

  /**
   * Generate SLA report
   */
  async generateSLAReport() {
    const allTransactions = await this.transactionManager.getTransactions();
    const activeTransactions = allTransactions.filter(t => 
      [TRANSACTION_STATUS.PAYMENT_SUBMITTED, TRANSACTION_STATUS.PAYMENT_VERIFIED, TRANSACTION_STATUS.IMPLEMENTING]
        .includes(t.status)
    );
    
    const overdueTransactions = await this.getOverdueTransactions();
    const atRiskTransactions = await this.getTransactionsAtRisk();
    
    // Calculate average processing times
    const completedTransactions = allTransactions.filter(t => t.status === TRANSACTION_STATUS.COMPLETED);
    let avgPaymentVerificationTime = 0;
    let avgImplementationTime = 0;
    
    if (completedTransactions.length > 0) {
      const verificationTimes = [];
      const implementationTimes = [];
      
      completedTransactions.forEach(transaction => {
        const submissionTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_SUBMITTED);
        const verificationTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_VERIFIED);
        const completionTime = this.getStatusTimestamp(transaction, TRANSACTION_STATUS.COMPLETED);
        
        if (verificationTime > submissionTime) {
          verificationTimes.push(verificationTime - submissionTime);
        }
        
        if (completionTime > verificationTime) {
          implementationTimes.push(completionTime - verificationTime);
        }
      });
      
      if (verificationTimes.length > 0) {
        avgPaymentVerificationTime = verificationTimes.reduce((a, b) => a + b, 0) / verificationTimes.length;
      }
      
      if (implementationTimes.length > 0) {
        avgImplementationTime = implementationTimes.reduce((a, b) => a + b, 0) / implementationTimes.length;
      }
    }
    
    return {
      activeTransactions: activeTransactions.length,
      overdueCount: overdueTransactions.length,
      atRiskCount: atRiskTransactions.length,
      completedTransactions: completedTransactions.length,
      avgPaymentVerificationTime: this.formatDuration(avgPaymentVerificationTime),
      avgImplementationTime: this.formatDuration(avgImplementationTime),
      slaCompliance: completedTransactions.length > 0 
        ? Math.round(((completedTransactions.length - overdueTransactions.length) / completedTransactions.length) * 100)
        : 100,
      overdueTransactions: overdueTransactions.map(t => ({
        id: t.id.slice(0, 8),
        item: t.itemLabel,
        status: t.status,
        overdueDuration: this.formatDuration(Date.now() - this.getRelevantTimestamp(t)),
        price: t.price,
        isHighValue: t.price >= 50
      }))
    };
  }

  /**
   * Get relevant timestamp for SLA calculation
   */
  getRelevantTimestamp(transaction) {
    switch (transaction.status) {
      case TRANSACTION_STATUS.PAYMENT_SUBMITTED:
        return this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_SUBMITTED);
      case TRANSACTION_STATUS.PAYMENT_VERIFIED:
      case TRANSACTION_STATUS.IMPLEMENTING:
        return this.getStatusTimestamp(transaction, TRANSACTION_STATUS.PAYMENT_VERIFIED);
      default:
        return new Date(transaction.createdAt).getTime();
    }
  }

  /**
   * Format duration in human-readable format
   */
  formatDuration(milliseconds) {
    if (milliseconds === 0) return '0m';
    
    const hours = Math.floor(milliseconds / (60 * 60 * 1000));
    const minutes = Math.floor((milliseconds % (60 * 60 * 1000)) / (60 * 1000));
    
    if (hours >= 24) {
      const days = Math.floor(hours / 24);
      const remainingHours = hours % 24;
      return `${days}d ${remainingHours}h`;
    } else if (hours >= 1) {
      return `${hours}h ${minutes}m`;
    } else {
      return `${minutes}m`;
    }
  }

  /**
   * Check for transactions needing escalation
   */
  async checkForEscalation() {
    const overdueTransactions = await this.getOverdueTransactions();
    const atRiskTransactions = await this.getTransactionsAtRisk();
    
    const needsEscalation = [];
    
    // Add overdue transactions
    overdueTransactions.forEach(transaction => {
      const cacheKey = `overdue_${transaction.id}`;
      if (!this.escalationCache.has(cacheKey)) {
        needsEscalation.push({
          transaction,
          type: 'OVERDUE',
          priority: transaction.price >= 50 ? 'HIGH' : 'MEDIUM'
        });
        this.escalationCache.set(cacheKey, Date.now());
      }
    });
    
    // Add at-risk transactions
    atRiskTransactions.forEach(transaction => {
      const cacheKey = `at_risk_${transaction.id}`;
      if (!this.escalationCache.has(cacheKey)) {
        needsEscalation.push({
          transaction,
          type: 'AT_RISK',
          priority: transaction.price >= 50 ? 'HIGH' : 'LOW'
        });
        this.escalationCache.set(cacheKey, Date.now());
      }
    });
    
    return needsEscalation;
  }

  /**
   * Clear escalation cache for resolved transactions
   */
  async clearResolvedEscalations() {
    const activeTransactions = await this.transactionManager.getTransactions();
    const activeIds = new Set(activeTransactions
      .filter(t => [TRANSACTION_STATUS.PAYMENT_SUBMITTED, TRANSACTION_STATUS.PAYMENT_VERIFIED, TRANSACTION_STATUS.IMPLEMENTING]
        .includes(t.status))
      .map(t => t.id)
    );
    
    // Remove cache entries for resolved transactions
    for (const [key, timestamp] of this.escalationCache.entries()) {
      const transactionId = key.split('_').slice(1).join('_');
      if (!activeIds.has(transactionId)) {
        this.escalationCache.delete(key);
      }
    }
  }
}

module.exports = {
  SLAManager,
  SLA_TARGETS
};