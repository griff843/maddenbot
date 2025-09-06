const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const TRANSACTION_STATUS = {
  PENDING: 'PENDING',
  PAYMENT_SUBMITTED: 'PAYMENT_SUBMITTED', 
  PAYMENT_VERIFIED: 'PAYMENT_VERIFIED',
  IMPLEMENTING: 'IMPLEMENTING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED'
};

const TRANSACTION_TYPES = {
  TEAM_PURCHASE: 'TEAM_PURCHASE',
  DEV_SHOP_ITEM: 'DEV_SHOP_ITEM',
  STORE_PACKAGE: 'STORE_PACKAGE'
};

class TransactionManager {
  constructor() {
    this.transactionsFile = path.join(__dirname, '..', 'storage', 'transactions.json');
    this.auditLogFile = path.join(__dirname, '..', 'storage', 'audit-log.json');
    this.paymentProofsDir = path.join(__dirname, '..', 'storage', 'payment-proofs');
  }

  async ensureStorageExists() {
    try {
      await fs.access(this.transactionsFile);
    } catch {
      await fs.writeFile(this.transactionsFile, JSON.stringify([]));
    }

    try {
      await fs.access(this.auditLogFile);
    } catch {
      await fs.writeFile(this.auditLogFile, JSON.stringify([]));
    }

    try {
      await fs.access(this.paymentProofsDir);
    } catch {
      await fs.mkdir(this.paymentProofsDir, { recursive: true });
    }
  }

  async createTransaction(transactionData) {
    await this.ensureStorageExists();
    
    const transaction = {
      id: uuidv4(),
      userId: transactionData.userId,
      username: transactionData.username,
      type: transactionData.type,
      status: TRANSACTION_STATUS.PENDING,
      
      // Purchase details
      itemKey: transactionData.itemKey,
      itemLabel: transactionData.itemLabel,
      price: transactionData.price,
      quantity: transactionData.quantity || 1,
      
      // Context data
      teamId: transactionData.teamId || null,
      playerName: transactionData.playerName || null,
      previousData: transactionData.previousData || null, // For rollbacks
      
      // Timestamps
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      
      // Commissioner tracking
      assignedCommissioner: null,
      verifyingCommissioner: null,
      implementingCommissioner: null,
      
      // Payment proof
      paymentProofUrl: null,
      paymentMethod: null,
      
      // Implementation tracking
      implementationNotes: null,
      implementedAt: null,
      
      // History
      statusHistory: [{
        status: TRANSACTION_STATUS.PENDING,
        timestamp: new Date().toISOString(),
        commissionerId: null,
        notes: 'Transaction created'
      }]
    };

    const transactions = await this.getTransactions();
    transactions.push(transaction);
    await fs.writeFile(this.transactionsFile, JSON.stringify(transactions, null, 2));
    
    await this.logAudit({
      transactionId: transaction.id,
      action: 'CREATED',
      userId: transactionData.userId,
      commissionerId: null,
      details: `Transaction created for ${transactionData.itemLabel}`
    });

    return transaction;
  }

  async updateTransactionStatus(transactionId, newStatus, commissionerId, notes = null) {
    await this.ensureStorageExists();
    
    const transactions = await this.getTransactions();
    const transactionIndex = transactions.findIndex(t => t.id === transactionId);
    
    if (transactionIndex === -1) {
      throw new Error('Transaction not found');
    }

    const transaction = transactions[transactionIndex];
    const oldStatus = transaction.status;
    
    transaction.status = newStatus;
    transaction.updatedAt = new Date().toISOString();
    
    // Update commissioner assignments based on status
    if (newStatus === TRANSACTION_STATUS.PAYMENT_VERIFIED) {
      transaction.verifyingCommissioner = commissionerId;
    } else if (newStatus === TRANSACTION_STATUS.IMPLEMENTING) {
      transaction.implementingCommissioner = commissionerId;
    } else if (newStatus === TRANSACTION_STATUS.COMPLETED) {
      transaction.implementedAt = new Date().toISOString();
      if (notes) transaction.implementationNotes = notes;
    }

    // Add to status history
    transaction.statusHistory.push({
      status: newStatus,
      timestamp: new Date().toISOString(),
      commissionerId: commissionerId,
      notes: notes || `Status changed from ${oldStatus} to ${newStatus}`
    });

    transactions[transactionIndex] = transaction;
    await fs.writeFile(this.transactionsFile, JSON.stringify(transactions, null, 2));
    
    await this.logAudit({
      transactionId: transactionId,
      action: 'STATUS_UPDATED',
      userId: transaction.userId,
      commissionerId: commissionerId,
      details: `Status changed from ${oldStatus} to ${newStatus}${notes ? `: ${notes}` : ''}`
    });

    return transaction;
  }

  async addPaymentProof(transactionId, paymentProofUrl, paymentMethod, commissionerId) {
    await this.ensureStorageExists();
    
    const transactions = await this.getTransactions();
    const transactionIndex = transactions.findIndex(t => t.id === transactionId);
    
    if (transactionIndex === -1) {
      throw new Error('Transaction not found');
    }

    const transaction = transactions[transactionIndex];
    transaction.paymentProofUrl = paymentProofUrl;
    transaction.paymentMethod = paymentMethod;
    transaction.updatedAt = new Date().toISOString();
    
    // Auto-update status to PAYMENT_SUBMITTED
    transaction.status = TRANSACTION_STATUS.PAYMENT_SUBMITTED;
    transaction.statusHistory.push({
      status: TRANSACTION_STATUS.PAYMENT_SUBMITTED,
      timestamp: new Date().toISOString(),
      commissionerId: commissionerId,
      notes: `Payment proof submitted via ${paymentMethod}`
    });

    transactions[transactionIndex] = transaction;
    await fs.writeFile(this.transactionsFile, JSON.stringify(transactions, null, 2));
    
    await this.logAudit({
      transactionId: transactionId,
      action: 'PAYMENT_PROOF_ADDED',
      userId: transaction.userId,
      commissionerId: commissionerId,
      details: `Payment proof added: ${paymentMethod}`
    });

    return transaction;
  }

  async getTransactions() {
    await this.ensureStorageExists();
    try {
      const data = await fs.readFile(this.transactionsFile, 'utf8');
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  async getTransactionById(transactionId) {
    const transactions = await this.getTransactions();
    return transactions.find(t => t.id === transactionId);
  }

  async getTransactionsByUser(userId) {
    const transactions = await this.getTransactions();
    return transactions.filter(t => t.userId === userId);
  }

  async getTransactionsByStatus(status) {
    const transactions = await this.getTransactions();
    return transactions.filter(t => t.status === status);
  }

  async getPendingPayments() {
    return await this.getTransactionsByStatus(TRANSACTION_STATUS.PAYMENT_SUBMITTED);
  }

  async getPendingImplementations() {
    const transactions = await this.getTransactions();
    return transactions.filter(t => 
      t.status === TRANSACTION_STATUS.PAYMENT_VERIFIED || 
      t.status === TRANSACTION_STATUS.IMPLEMENTING
    );
  }

  async logAudit(auditData) {
    await this.ensureStorageExists();
    
    const auditEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      transactionId: auditData.transactionId,
      action: auditData.action,
      userId: auditData.userId,
      commissionerId: auditData.commissionerId,
      details: auditData.details
    };

    try {
      const auditLog = JSON.parse(await fs.readFile(this.auditLogFile, 'utf8'));
      auditLog.push(auditEntry);
      await fs.writeFile(this.auditLogFile, JSON.stringify(auditLog, null, 2));
    } catch {
      await fs.writeFile(this.auditLogFile, JSON.stringify([auditEntry], null, 2));
    }
  }

  async getAuditLog(transactionId = null, limit = 100) {
    await this.ensureStorageExists();
    try {
      const auditLog = JSON.parse(await fs.readFile(this.auditLogFile, 'utf8'));
      let filteredLog = transactionId 
        ? auditLog.filter(entry => entry.transactionId === transactionId)
        : auditLog;
      
      return filteredLog
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .slice(0, limit);
    } catch {
      return [];
    }
  }

  // Rollback functionality
  async createRollbackTransaction(originalTransactionId, commissionerId, reason) {
    const originalTransaction = await this.getTransactionById(originalTransactionId);
    if (!originalTransaction) {
      throw new Error('Original transaction not found');
    }

    if (originalTransaction.status !== TRANSACTION_STATUS.COMPLETED) {
      throw new Error('Can only rollback completed transactions');
    }

    const rollbackTransaction = await this.createTransaction({
      userId: originalTransaction.userId,
      username: originalTransaction.username,
      type: originalTransaction.type,
      itemKey: `ROLLBACK_${originalTransaction.itemKey}`,
      itemLabel: `Rollback: ${originalTransaction.itemLabel}`,
      price: -originalTransaction.price, // Negative for refund
      quantity: originalTransaction.quantity,
      teamId: originalTransaction.teamId,
      playerName: originalTransaction.playerName,
      previousData: originalTransaction.previousData
    });

    // Add rollback reference
    const transactions = await this.getTransactions();
    const rollbackIndex = transactions.findIndex(t => t.id === rollbackTransaction.id);
    transactions[rollbackIndex].originalTransactionId = originalTransactionId;
    transactions[rollbackIndex].rollbackReason = reason;
    await fs.writeFile(this.transactionsFile, JSON.stringify(transactions, null, 2));

    await this.logAudit({
      transactionId: rollbackTransaction.id,
      action: 'ROLLBACK_CREATED',
      userId: originalTransaction.userId,
      commissionerId: commissionerId,
      details: `Rollback created for transaction ${originalTransactionId}: ${reason}`
    });

    return rollbackTransaction;
  }

  formatTransactionForDisplay(transaction) {
    const statusEmojis = {
      [TRANSACTION_STATUS.PENDING]: '⏳',
      [TRANSACTION_STATUS.PAYMENT_SUBMITTED]: '💳',
      [TRANSACTION_STATUS.PAYMENT_VERIFIED]: '✅',
      [TRANSACTION_STATUS.IMPLEMENTING]: '⚙️',
      [TRANSACTION_STATUS.COMPLETED]: '🎉',
      [TRANSACTION_STATUS.CANCELLED]: '❌',
      [TRANSACTION_STATUS.REFUNDED]: '💸'
    };

    return {
      ...transaction,
      statusEmoji: statusEmojis[transaction.status] || '❓',
      formattedPrice: `$${Math.abs(transaction.price)}${transaction.price < 0 ? ' (refund)' : ''}`,
      shortId: transaction.id.slice(0, 8),
      timeAgo: this.getTimeAgo(transaction.createdAt)
    };
  }

  getTimeAgo(timestamp) {
    const now = new Date();
    const then = new Date(timestamp);
    const diffMs = now - then;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) return `${diffDays}d ago`;
    if (diffHours > 0) return `${diffHours}h ago`;
    if (diffMins > 0) return `${diffMins}m ago`;
    return 'Just now';
  }
}

module.exports = {
  TransactionManager,
  TRANSACTION_STATUS,
  TRANSACTION_TYPES
};