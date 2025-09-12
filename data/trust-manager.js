// Trust levels and requirements
const TRUST_LEVELS = {
  NEW: 'NEW',           // 0 completed purchases
  TRUSTED: 'TRUSTED',   // 3+ completed purchases  
  VIP: 'VIP'            // 10+ completed purchases, $200+ total spent
};

const TRUST_REQUIREMENTS = {
  [TRUST_LEVELS.TRUSTED]: { completedPurchases: 3, totalSpent: 0 },
  [TRUST_LEVELS.VIP]: { completedPurchases: 10, totalSpent: 200 }
};

const TRUST_BENEFITS = {
  [TRUST_LEVELS.NEW]: {
    autoApproval: false,
    priorityQueue: false,
    maxAutoApprovalAmount: 0
  },
  [TRUST_LEVELS.TRUSTED]: {
    autoApproval: true,
    priorityQueue: false,
    maxAutoApprovalAmount: 25  // Auto-approve purchases up to $25
  },
  [TRUST_LEVELS.VIP]: {
    autoApproval: true,
    priorityQueue: true,
    maxAutoApprovalAmount: 100  // Auto-approve purchases up to $100
  }
};

class TrustManager {
  constructor() {
    // No dependencies to avoid circular imports
  }

  /**
   * Calculate user's trust level based on transaction history
   */
  async calculateTrustLevel(userId, transactions = null) {
    if (!transactions) {
      const { TransactionManager } = require('./transaction-manager.js');
      const transactionManager = new TransactionManager();
      transactions = await transactionManager.getTransactionsByUser(userId);
    }
    
    // Only count completed transactions
    const completedTransactions = transactions.filter(t => 
      t.status === 'COMPLETED' && t.price > 0
    );
    
    const completedPurchases = completedTransactions.length;
    const totalSpent = completedTransactions.reduce((sum, t) => sum + t.price, 0);
    
    // Determine trust level
    if (completedPurchases >= TRUST_REQUIREMENTS[TRUST_LEVELS.VIP].completedPurchases && 
        totalSpent >= TRUST_REQUIREMENTS[TRUST_LEVELS.VIP].totalSpent) {
      return TRUST_LEVELS.VIP;
    } else if (completedPurchases >= TRUST_REQUIREMENTS[TRUST_LEVELS.TRUSTED].completedPurchases) {
      return TRUST_LEVELS.TRUSTED;
    } else {
      return TRUST_LEVELS.NEW;
    }
  }

  /**
   * Get user's trust profile with stats
   */
  async getUserTrustProfile(userId, transactions = null) {
    if (!transactions) {
      const { TransactionManager } = require('./transaction-manager.js');
      const transactionManager = new TransactionManager();
      transactions = await transactionManager.getTransactionsByUser(userId);
    }
    
    const completedTransactions = transactions.filter(t => 
      t.status === 'COMPLETED' && t.price > 0
    );
    
    const completedPurchases = completedTransactions.length;
    const totalSpent = completedTransactions.reduce((sum, t) => sum + t.price, 0);
    const trustLevel = await this.calculateTrustLevel(userId, transactions);
    const benefits = TRUST_BENEFITS[trustLevel];
    
    // Calculate progress to next level
    let progressToNext = null;
    if (trustLevel === TRUST_LEVELS.NEW) {
      const needed = TRUST_REQUIREMENTS[TRUST_LEVELS.TRUSTED].completedPurchases - completedPurchases;
      progressToNext = {
        nextLevel: TRUST_LEVELS.TRUSTED,
        purchasesNeeded: Math.max(0, needed),
        spentNeeded: 0
      };
    } else if (trustLevel === TRUST_LEVELS.TRUSTED) {
      const purchasesNeeded = Math.max(0, TRUST_REQUIREMENTS[TRUST_LEVELS.VIP].completedPurchases - completedPurchases);
      const spentNeeded = Math.max(0, TRUST_REQUIREMENTS[TRUST_LEVELS.VIP].totalSpent - totalSpent);
      if (purchasesNeeded > 0 || spentNeeded > 0) {
        progressToNext = {
          nextLevel: TRUST_LEVELS.VIP,
          purchasesNeeded,
          spentNeeded
        };
      }
    }
    
    return {
      userId,
      trustLevel,
      completedPurchases,
      totalSpent,
      benefits,
      progressToNext,
      recentTransactions: transactions.slice(-5).reverse() // Last 5 transactions
    };
  }

  /**
   * Check if transaction qualifies for auto-approval
   */
  async canAutoApprove(userId, transactionAmount, transactions = null) {
    const trustLevel = await this.calculateTrustLevel(userId, transactions);
    const benefits = TRUST_BENEFITS[trustLevel];
    
    return benefits.autoApproval && transactionAmount <= benefits.maxAutoApprovalAmount;
  }

  /**
   * Check if user gets priority queue access
   */
  async hasPriorityQueue(userId, transactions = null) {
    const trustLevel = await this.calculateTrustLevel(userId, transactions);
    return TRUST_BENEFITS[trustLevel].priorityQueue;
  }

  /**
   * Get trust level display info
   */
  getTrustLevelDisplay(trustLevel) {
    const displays = {
      [TRUST_LEVELS.NEW]: {
        emoji: '🆕',
        name: 'New Player', 
        color: 0x999999,
        description: 'Complete 3 purchases to become Trusted'
      },
      [TRUST_LEVELS.TRUSTED]: {
        emoji: '✅',
        name: 'Trusted Player',
        color: 0x00aa00,
        description: 'Auto-approval up to $25, complete 10 purchases + $200 spent for VIP'
      },
      [TRUST_LEVELS.VIP]: {
        emoji: '👑',
        name: 'VIP Player',
        color: 0xffd700,
        description: 'Auto-approval up to $100, priority queue access'
      }
    };
    
    return displays[trustLevel] || displays[TRUST_LEVELS.NEW];
  }

  /**
   * Auto-approve eligible transactions
   */
  async processAutoApprovals() {
    const { TransactionManager } = require('./transaction-manager.js');
    const transactionManager = new TransactionManager();
    
    const pendingTransactions = await transactionManager.getTransactionsByStatus('PENDING');
    const autoApproved = [];
    
    for (const transaction of pendingTransactions) {
      const canApprove = await this.canAutoApprove(transaction.userId, transaction.price);
      
      if (canApprove) {
        try {
          // Auto-verify payment (skip payment proof requirement)
          await transactionManager.updateTransactionStatus(
            transaction.id,
            'PAYMENT_VERIFIED',
            'auto-system',
            `Auto-approved based on trust level for $${transaction.price} purchase`
          );
          
          // Mark for implementation
          await transactionManager.updateTransactionStatus(
            transaction.id,
            'IMPLEMENTING',
            'auto-system',
            `Auto-assigned for implementation - trusted player`
          );
          
          autoApproved.push(transaction);
        } catch (error) {
          console.error(`Auto-approval failed for transaction ${transaction.id}:`, error);
        }
      }
    }
    
    return autoApproved;
  }

  /**
   * Get trust level statistics for all users
   */
  async getTrustLevelStats() {
    const { TransactionManager } = require('./transaction-manager.js');
    const transactionManager = new TransactionManager();
    
    const allTransactions = await transactionManager.getTransactions();
    const userIds = [...new Set(allTransactions.map(t => t.userId))];
    
    const stats = {
      [TRUST_LEVELS.NEW]: 0,
      [TRUST_LEVELS.TRUSTED]: 0,
      [TRUST_LEVELS.VIP]: 0,
      totalUsers: userIds.length
    };
    
    for (const userId of userIds) {
      const userTransactions = allTransactions.filter(t => t.userId === userId);
      const trustLevel = await this.calculateTrustLevel(userId, userTransactions);
      stats[trustLevel]++;
    }
    
    return stats;
  }

  /**
   * Get VIP users for special handling
   */
  async getVIPUsers() {
    const { TransactionManager } = require('./transaction-manager.js');
    const transactionManager = new TransactionManager();
    
    const allTransactions = await transactionManager.getTransactions();
    const userIds = [...new Set(allTransactions.map(t => t.userId))];
    const vipUsers = [];
    
    for (const userId of userIds) {
      const userTransactions = allTransactions.filter(t => t.userId === userId);
      const trustLevel = await this.calculateTrustLevel(userId, userTransactions);
      if (trustLevel === TRUST_LEVELS.VIP) {
        const profile = await this.getUserTrustProfile(userId, userTransactions);
        vipUsers.push(profile);
      }
    }
    
    return vipUsers.sort((a, b) => b.totalSpent - a.totalSpent); // Sort by total spent
  }
}

module.exports = {
  TrustManager,
  TRUST_LEVELS,
  TRUST_BENEFITS
};