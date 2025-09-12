/**
 * Bid Payment Manager
 * Handles 2-hour payment deadlines for bid winners
 */

const { loadData, saveData } = require('./storage');

class BidPaymentManager {
  constructor() {
    this.paymentDeadlines = loadData('bid-payment-deadlines') || {};
    this.paymentTimers = new Map();
  }

  /**
   * Start 2-hour payment countdown for bid winner
   */
  async startBidPaymentDeadline(winnerId, teamName, amount, threadId, guild) {
    const deadlineId = this.generateDeadlineId();
    const deadlineData = {
      id: deadlineId,
      winnerId: winnerId,
      teamName: teamName,
      amount: amount,
      threadId: threadId,
      status: 'pending_payment',
      createdAt: Date.now(),
      paymentDeadline: Date.now() + (2 * 60 * 60 * 1000), // 2 hours
      guildId: guild.id
    };

    this.paymentDeadlines[deadlineId] = deadlineData;
    saveData('bid-payment-deadlines', this.paymentDeadlines);

    // Set 2-hour timer
    const timer = setTimeout(async () => {
      await this.handleBidPaymentTimeout(deadlineId, guild);
    }, 2 * 60 * 60 * 1000);

    this.paymentTimers.set(deadlineId, timer);

    // Also set 1.5 hour warning
    const warningTimer = setTimeout(async () => {
      await this.sendPaymentWarning(deadlineId, guild);
    }, 1.5 * 60 * 60 * 1000);

    this.paymentTimers.set(`warning_${deadlineId}`, warningTimer);

    console.log(`⏰ Bid payment deadline started: ${teamName} winner ${winnerId} (2h deadline)`);
    return { success: true, deadlineId, paymentDeadline: deadlineData.paymentDeadline };
  }

  /**
   * Send 30-minute warning
   */
  async sendPaymentWarning(deadlineId, guild) {
    const deadline = this.paymentDeadlines[deadlineId];
    if (!deadline || deadline.status !== 'pending_payment') return;

    try {
      const user = await guild.client.users.fetch(deadline.winnerId);
      await user.send({
        content: `⚠️ **Payment Deadline Warning**\n\n` +
                `You have **30 minutes** remaining to submit payment for **${deadline.teamName}**!\n\n` +
                `**Amount Due:** $${deadline.amount}\n` +
                `**Deadline:** <t:${Math.floor(deadline.paymentDeadline / 1000)}:R>\n\n` +
                `If payment is not submitted on time, the team will be offered to the runner-up bidder.`
      });

      console.log(`⚠️ Payment warning sent to ${user.username} for ${deadline.teamName}`);
    } catch (error) {
      console.error('Failed to send payment warning:', error);
    }
  }

  /**
   * Handle payment timeout - offer to runner-up
   */
  async handleBidPaymentTimeout(deadlineId, guild) {
    const deadline = this.paymentDeadlines[deadlineId];
    if (!deadline || deadline.status !== 'pending_payment') return;

    // Mark as expired
    deadline.status = 'expired';
    deadline.expiredAt = Date.now();
    this.paymentDeadlines[deadlineId] = deadline;
    saveData('bid-payment-deadlines', this.paymentDeadlines);

    // Clean up timers
    this.paymentTimers.delete(deadlineId);
    this.paymentTimers.delete(`warning_${deadlineId}`);

    // TODO: Implement runner-up offering logic here
    // For now, just notify the expired winner
    try {
      const user = await guild.client.users.fetch(deadline.winnerId);
      await user.send({
        content: `⏰ **Payment Deadline Expired**\n\n` +
                `Your payment deadline for **${deadline.teamName}** has expired.\n\n` +
                `The team will now be offered to runner-up bidders. You may lose your claim to this team.`
      });

      // Notify in the bid thread
      const thread = guild.channels.cache.get(deadline.threadId);
      if (thread) {
        await thread.send({
          content: `⏰ **Payment Deadline Expired**\n\n` +
                  `<@${deadline.winnerId}> failed to submit payment within 2 hours.\n\n` +
                  `The team is now being offered to runner-up bidders.`
        });
      }

      console.log(`⏰ Bid payment expired: ${deadline.teamName} winner ${deadline.winnerId}`);
    } catch (error) {
      console.error('Failed to notify payment timeout:', error);
    }
  }

  /**
   * Complete payment (mark as paid)
   */
  async completeBidPayment(deadlineId, guild) {
    const deadline = this.paymentDeadlines[deadlineId];
    if (!deadline || deadline.status !== 'pending_payment') {
      return { success: false, error: 'Invalid or expired payment deadline' };
    }

    // Mark as completed
    deadline.status = 'completed';
    deadline.completedAt = Date.now();
    this.paymentDeadlines[deadlineId] = deadline;
    saveData('bid-payment-deadlines', this.paymentDeadlines);

    // Clear timers
    const timer = this.paymentTimers.get(deadlineId);
    const warningTimer = this.paymentTimers.get(`warning_${deadlineId}`);
    
    if (timer) {
      clearTimeout(timer);
      this.paymentTimers.delete(deadlineId);
    }
    if (warningTimer) {
      clearTimeout(warningTimer);
      this.paymentTimers.delete(`warning_${deadlineId}`);
    }

    console.log(`✅ Bid payment completed: ${deadline.teamName} by ${deadline.winnerId}`);
    return { success: true };
  }

  /**
   * Find deadline by team name
   */
  findDeadlineByTeam(teamName) {
    return Object.values(this.paymentDeadlines).find(deadline => 
      deadline.teamName === teamName && deadline.status === 'pending_payment'
    );
  }

  /**
   * Find deadline by winner ID
   */
  findDeadlineByWinner(winnerId) {
    return Object.values(this.paymentDeadlines).find(deadline => 
      deadline.winnerId === winnerId && deadline.status === 'pending_payment'
    );
  }

  /**
   * Get all pending payment deadlines
   */
  getPendingDeadlines() {
    return Object.values(this.paymentDeadlines).filter(deadline => 
      deadline.status === 'pending_payment'
    );
  }

  /**
   * Get remaining time
   */
  getTimeRemaining(deadlineId) {
    const deadline = this.paymentDeadlines[deadlineId];
    if (!deadline || deadline.status !== 'pending_payment') return 0;

    return Math.max(0, deadline.paymentDeadline - Date.now());
  }

  /**
   * Generate unique deadline ID
   */
  generateDeadlineId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `BIDPAY-${random}${timestamp.slice(-4).toUpperCase()}`;
  }

  /**
   * Initialize timers on bot restart
   */
  async initializeTimers(client) {
    const pendingDeadlines = Object.values(this.paymentDeadlines).filter(deadline => 
      deadline.status === 'pending_payment'
    );

    let recoveredCount = 0;

    for (const deadline of pendingDeadlines) {
      const timeRemaining = this.getTimeRemaining(deadline.id);
      
      if (timeRemaining > 0) {
        // Set timer for remaining time
        const timer = setTimeout(async () => {
          const guild = await client.guilds.fetch(deadline.guildId);
          await this.handleBidPaymentTimeout(deadline.id, guild);
        }, timeRemaining);

        this.paymentTimers.set(deadline.id, timer);

        // Also set warning timer if more than 30 minutes left
        if (timeRemaining > 30 * 60 * 1000) {
          const warningTime = timeRemaining - (30 * 60 * 1000);
          const warningTimer = setTimeout(async () => {
            const guild = await client.guilds.fetch(deadline.guildId);
            await this.sendPaymentWarning(deadline.id, guild);
          }, warningTime);

          this.paymentTimers.set(`warning_${deadline.id}`, warningTimer);
        }
        
        const minutesLeft = Math.ceil(timeRemaining / (1000 * 60));
        console.log(`⏰ Recovered bid payment timer: ${deadline.teamName} (${minutesLeft}m remaining)`);
        recoveredCount++;
      } else {
        // Timer already expired
        deadline.status = 'expired';
        deadline.expiredAt = Date.now();
      }
    }

    if (recoveredCount > 0) {
      saveData('bid-payment-deadlines', this.paymentDeadlines);
      console.log(`✅ Recovered ${recoveredCount} active bid payment timers`);
    }
  }

  /**
   * Cleanup old deadlines
   */
  cleanup() {
    const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
    let cleanedCount = 0;

    Object.keys(this.paymentDeadlines).forEach(deadlineId => {
      const deadline = this.paymentDeadlines[deadlineId];
      if ((deadline.completedAt && deadline.completedAt < oneWeekAgo) ||
          (deadline.expiredAt && deadline.expiredAt < oneWeekAgo)) {
        delete this.paymentDeadlines[deadlineId];
        cleanedCount++;
      }
    });

    if (cleanedCount > 0) {
      saveData('bid-payment-deadlines', this.paymentDeadlines);
      console.log(`🧹 Cleaned up ${cleanedCount} old bid payment deadlines`);
    }
  }
}

module.exports = new BidPaymentManager();