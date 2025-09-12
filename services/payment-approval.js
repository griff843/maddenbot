/**
 * Payment Approval Service
 * Handles commissioner payment verification with one-click approval
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { loadData, saveData } = require('./storage');
const config = require('../config');

class PaymentApprovalService {
  constructor() {
    this.pendingApprovals = loadData('pending-approvals') || [];
    this.completedApprovals = loadData('completed-approvals') || [];
    this.pendingUpgrades = loadData('pending-upgrades') || [];
  }

  /**
   * Create approval request when user uploads payment proof
   */
  async createApprovalRequest({
    userId,
    userName,
    paymentCode,
    amount,
    method,
    itemType, // 'team_claim' or 'dev_shop'
    itemLabel,
    teamId = null,
    screenshotUrl = null,
    channelId,
    messageId = null
  }) {
    const approvalId = this.generateApprovalId();
    
    const approval = {
      id: approvalId,
      userId: userId,
      userName: userName,
      paymentCode: paymentCode,
      amount: parseFloat(amount),
      method: method.toUpperCase(),
      itemType: itemType,
      itemLabel: itemLabel,
      teamId: teamId,
      screenshotUrl: screenshotUrl,
      channelId: channelId,
      messageId: messageId,
      status: 'pending',
      createdAt: new Date().toISOString(),
      approvedBy: null,
      approvedAt: null,
      notificationSent: false
    };

    this.pendingApprovals.push(approval);
    await this.savePendingApprovals();

    console.log(`💳 Payment approval request created: ${approvalId} - ${itemLabel} ($${amount}) for ${userName}`);
    return approval;
  }

  /**
   * Generate approval embed for commissioners
   */
  createApprovalEmbed(approval) {
    const isTeamClaim = approval.itemType === 'team_claim';
    const color = isTeamClaim ? 0x00ff00 : 0x0099ff;
    const emoji = isTeamClaim ? '🏈' : '🎮';
    
    const embed = new EmbedBuilder()
      .setTitle(`${emoji} Payment Verification Required`)
      .setDescription(`**${approval.itemLabel}** payment needs approval`)
      .setColor(color)
      .addFields(
        { name: '👤 Player', value: `<@${approval.userId}>`, inline: true },
        { name: '💰 Amount', value: `$${approval.amount.toFixed(2)}`, inline: true },
        { name: '💳 Method', value: approval.method, inline: true },
        { name: '🔢 Payment Code', value: `\`${approval.paymentCode}\``, inline: true },
        { name: '📅 Submitted', value: `<t:${Math.floor(new Date(approval.createdAt).getTime() / 1000)}:R>`, inline: true }
      );

    if (approval.teamId) {
      embed.addFields({ name: '🏈 Team', value: approval.teamId, inline: true });
    }

    if (approval.screenshotUrl) {
      embed.setImage(approval.screenshotUrl);
      embed.addFields({ name: '📱 Screenshot', value: '[View Screenshot](' + approval.screenshotUrl + ')', inline: false });
    }

    embed.setFooter({ text: `Approval ID: ${approval.id}` });
    embed.setTimestamp();

    return embed;
  }

  /**
   * Create approval buttons
   */
  createApprovalButtons(approvalId) {
    return new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`approve_payment_${approvalId}`)
          .setLabel('✅ Approve Payment')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`reject_payment_${approvalId}`)
          .setLabel('❌ Reject Payment')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`need_info_${approvalId}`)
          .setLabel('🔍 Need More Info')
          .setStyle(ButtonStyle.Secondary)
      );
  }

  /**
   * Handle commissioner approval button click
   */
  async handleApproval(approvalId, action, commissionerId, commissionerName) {
    const approval = this.pendingApprovals.find(a => a.id === approvalId);
    if (!approval) {
      return { success: false, error: `Order not found: ${approvalId}` };
    }

    if (approval.status !== 'pending') {
      return { success: false, error: 'This approval has already been processed' };
    }

    const now = new Date().toISOString();
    approval.status = action; // 'approved' or 'rejected' or 'needs_info'
    approval.approvedBy = commissionerId;
    approval.approvedAt = now;

    // Update the corresponding order in unified payment system
    if (action === 'approved') {
      try {
        const { UnifiedPaymentService } = require('./payments/unified-payment-service');
        const paymentService = new UnifiedPaymentService();
        
        // Find the order by payment code
        const order = await paymentService.findOrderByPaymentCode(approval.paymentCode);
        if (order) {
          await paymentService.verifyPayment(order.id, commissionerId, {
            approvalId: approval.id,
            verificationMethod: 'commissioner_approval'
          });
          console.log(`✅ Order ${order.id} verified after approval ${approvalId}`);
        } else {
          console.warn(`⚠️  No order found for payment code ${approval.paymentCode}`);
        }
      } catch (error) {
        console.error(`Error updating order for approval ${approvalId}:`, error);
      }
    } else if (action === 'rejected') {
      try {
        const { UnifiedPaymentService } = require('./payments/unified-payment-service');
        const paymentService = new UnifiedPaymentService();
        
        // Find the order by payment code and cancel it
        const order = await paymentService.findOrderByPaymentCode(approval.paymentCode);
        if (order) {
          await paymentService.updateOrderStatus(order.id, 'rejected', {
            rejectedBy: commissionerId,
            rejectedAt: now,
            approvalId: approval.id
          });
          console.log(`❌ Order ${order.id} rejected after approval ${approvalId}`);
        }
      } catch (error) {
        console.error(`Error rejecting order for approval ${approvalId}:`, error);
      }
    }

    // Move to completed approvals
    this.completedApprovals.push(approval);
    this.pendingApprovals = this.pendingApprovals.filter(a => a.id !== approvalId);

    await this.savePendingApprovals();
    await this.saveCompletedApprovals();

    console.log(`💳 Payment ${action}: ${approvalId} by ${commissionerName}`);

    if (action === 'approved') {
      if (approval.itemType === 'dev_shop') {
        // Add to pending upgrades queue
        await this.addToPendingUpgrades(approval);
      }
      // Team claims will be handled by the calling function for role assignment
    }

    return { success: true, approval: approval };
  }

  /**
   * Add approved dev shop purchase to pending upgrades queue
   */
  async addToPendingUpgrades(approval) {
    const upgrade = {
      id: this.generateUpgradeId(),
      userId: approval.userId,
      userName: approval.userName,
      teamId: approval.teamId,
      itemLabel: approval.itemLabel,
      amount: approval.amount,
      paymentCode: approval.paymentCode,
      approvalId: approval.id,
      status: 'pending',
      queuedAt: new Date().toISOString(),
      completedAt: null,
      completedBy: null
    };

    this.pendingUpgrades.push(upgrade);
    await this.savePendingUpgrades();

    console.log(`🎮 Added to pending upgrades: ${upgrade.id} - ${approval.itemLabel} for ${approval.userName}`);
    return upgrade;
  }

  /**
   * Get all pending approvals
   */
  getPendingApprovals() {
    return this.pendingApprovals;
  }

  /**
   * Get all pending upgrades
   */
  getPendingUpgrades() {
    return this.pendingUpgrades;
  }

  /**
   * Mark upgrade as complete
   */
  async completeUpgrade(upgradeId, completedBy) {
    const upgrade = this.pendingUpgrades.find(u => u.id === upgradeId);
    if (!upgrade) {
      return { success: false, error: 'Upgrade not found' };
    }

    upgrade.status = 'completed';
    upgrade.completedAt = new Date().toISOString();
    upgrade.completedBy = completedBy;

    // Remove from pending and save
    this.pendingUpgrades = this.pendingUpgrades.filter(u => u.id !== upgradeId);
    await this.savePendingUpgrades();

    // Log to completed (could create separate storage for this)
    console.log(`✅ Upgrade completed: ${upgradeId} - ${upgrade.itemLabel} for ${upgrade.userName}`);

    return { success: true, upgrade: upgrade };
  }

  /**
   * Generate unique approval ID
   */
  generateApprovalId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substr(2, 3);
    return `APV-${timestamp}-${random}`.toUpperCase();
  }

  /**
   * Generate unique upgrade ID
   */
  generateUpgradeId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substr(2, 3);
    return `UPG-${timestamp}-${random}`.toUpperCase();
  }

  /**
   * Save data to storage
   */
  async savePendingApprovals() {
    saveData('pending-approvals', this.pendingApprovals);
  }

  async saveCompletedApprovals() {
    saveData('completed-approvals', this.completedApprovals);
  }

  async savePendingUpgrades() {
    saveData('pending-upgrades', this.pendingUpgrades);
  }

  /**
   * Clean up duplicate orders for the same team claim
   */
  async cleanupDuplicateOrders() {
    try {
      const { UnifiedPaymentService } = require('./payments/unified-payment-service');
      const paymentService = new UnifiedPaymentService();
      
      const orders = await paymentService.getOrdersByStatus('pending');
      const teamClaimOrders = orders.filter(o => o.type === 'team_claim');
      
      // Group orders by user and team
      const orderGroups = {};
      teamClaimOrders.forEach(order => {
        const key = `${order.userId}_${order.teamId}`;
        if (!orderGroups[key]) orderGroups[key] = [];
        orderGroups[key].push(order);
      });
      
      let cleanedCount = 0;
      for (const [key, groupOrders] of Object.entries(orderGroups)) {
        if (groupOrders.length > 1) {
          // Keep the most recent order, cancel the rest
          const sortedOrders = groupOrders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          const keepOrder = sortedOrders[0];
          const duplicateOrders = sortedOrders.slice(1);
          
          for (const dupOrder of duplicateOrders) {
            await paymentService.updateOrderStatus(dupOrder.id, 'cancelled', {
              reason: 'duplicate_cleanup',
              keptOrderId: keepOrder.id
            });
            cleanedCount++;
          }
          
          console.log(`🧹 Cleaned ${duplicateOrders.length} duplicate orders for ${key}, kept ${keepOrder.id}`);
        }
      }
      
      return { success: true, cleanedCount };
    } catch (error) {
      console.error('Error cleaning up duplicate orders:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Create pending upgrades embed for commissioners
   */
  createPendingUpgradesEmbed() {
    const embed = new EmbedBuilder()
      .setTitle('📋 Pending Upgrades Queue')
      .setDescription('Upgrades waiting to be applied in-game')
      .setColor(0xff9900)
      .setTimestamp();

    if (this.pendingUpgrades.length === 0) {
      embed.addFields({ name: '✅ All Clear!', value: 'No pending upgrades at this time.', inline: false });
      return embed;
    }

    // Group by team for easier processing
    const byTeam = {};
    this.pendingUpgrades.forEach(upgrade => {
      if (!byTeam[upgrade.teamId]) byTeam[upgrade.teamId] = [];
      byTeam[upgrade.teamId].push(upgrade);
    });

    let fieldCount = 0;
    Object.keys(byTeam).forEach(teamId => {
      if (fieldCount >= 25) return; // Discord embed limit

      const teamUpgrades = byTeam[teamId];
      const upgradeList = teamUpgrades.map(u => 
        `• ${u.itemLabel} - <@${u.userId}> (${u.paymentCode})`
      ).join('\n');

      embed.addFields({
        name: `🏈 ${teamId}`,
        value: upgradeList,
        inline: false
      });
      fieldCount++;
    });

    embed.setFooter({ text: `${this.pendingUpgrades.length} total upgrades pending` });

    return embed;
  }
}

module.exports = {
  PaymentApprovalService
};