const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } = require('discord.js');
const { TransactionManager, TRANSACTION_STATUS } = require('../data/transaction-manager.js');

const transactionManager = new TransactionManager();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('my-purchases')
    .setDescription('View your purchase history and transaction status')
    .addStringOption(option =>
      option.setName('status')
        .setDescription('Filter by transaction status')
        .addChoices(
          { name: 'All', value: 'all' },
          { name: 'Pending Payment', value: 'PENDING' },
          { name: 'Payment Submitted', value: 'PAYMENT_SUBMITTED' },
          { name: 'Payment Verified', value: 'PAYMENT_VERIFIED' },
          { name: 'Being Implemented', value: 'IMPLEMENTING' },
          { name: 'Completed', value: 'COMPLETED' },
          { name: 'Cancelled', value: 'CANCELLED' }
        )
        .setRequired(false)
    )
    .addStringOption(option =>
      option.setName('transaction-id')
        .setDescription('View specific transaction details')
        .setRequired(false)
    ),

  async execute(interaction) {
    const userId = interaction.user.id;
    const statusFilter = interaction.options.getString('status') || 'all';
    const specificTransactionId = interaction.options.getString('transaction-id');

    try {
      if (specificTransactionId) {
        await showTransactionDetails(interaction, specificTransactionId, userId);
      } else {
        await showPurchaseHistory(interaction, userId, statusFilter);
      }
    } catch (error) {
      console.error('My purchases command error:', error);
      await interaction.reply({
        content: '❌ Error retrieving your purchase history. Please try again later.',
        ephemeral: true
      });
    }
  }
};

async function showTransactionDetails(interaction, transactionId, userId) {
  const transaction = await transactionManager.getTransactionById(transactionId);
  
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (transaction.userId !== userId) {
    return await interaction.reply({
      content: '❌ You can only view your own transactions.',
      ephemeral: true
    });
  }

  const formatted = transactionManager.formatTransactionForDisplay(transaction);
  
  const embed = new EmbedBuilder()
    .setTitle(`🧾 Transaction Details - ${formatted.shortId}`)
    .setColor(getStatusColor(transaction.status))
    .addFields(
      { name: 'Item', value: transaction.itemLabel, inline: true },
      { name: 'Price', value: formatted.formattedPrice, inline: true },
      { name: 'Status', value: `${formatted.statusEmoji} ${transaction.status}`, inline: true }
    );

  if (transaction.teamId) {
    embed.addFields({ name: 'Team', value: transaction.teamId, inline: true });
  }

  if (transaction.playerName) {
    embed.addFields({ name: 'Player', value: transaction.playerName, inline: true });
  }

  embed.addFields(
    { name: 'Created', value: `<t:${Math.floor(new Date(transaction.createdAt).getTime() / 1000)}:F>`, inline: true },
    { name: 'Last Updated', value: `<t:${Math.floor(new Date(transaction.updatedAt).getTime() / 1000)}:R>`, inline: true }
  );

  // Payment information
  if (transaction.paymentProofUrl) {
    embed.addFields({ 
      name: 'Payment Proof', 
      value: `[View Proof](${transaction.paymentProofUrl}) (${transaction.paymentMethod || 'Unknown method'})`, 
      inline: false 
    });
  }

  // Commissioner information
  const commissioners = [];
  if (transaction.verifyingCommissioner) {
    commissioners.push(`**Verified by:** <@${transaction.verifyingCommissioner}>`);
  }
  if (transaction.implementingCommissioner) {
    commissioners.push(`**Implementing:** <@${transaction.implementingCommissioner}>`);
  }
  
  if (commissioners.length > 0) {
    embed.addFields({ name: 'Commissioners', value: commissioners.join('\n'), inline: false });
  }

  // Implementation notes
  if (transaction.implementationNotes) {
    embed.addFields({ name: 'Implementation Notes', value: transaction.implementationNotes, inline: false });
  }

  // Status history (last 3 entries)
  if (transaction.statusHistory && transaction.statusHistory.length > 0) {
    const recentHistory = transaction.statusHistory.slice(-3);
    const historyText = recentHistory.map(entry => {
      const timestamp = `<t:${Math.floor(new Date(entry.timestamp).getTime() / 1000)}:R>`;
      const commissioner = entry.commissionerId ? `by <@${entry.commissionerId}>` : '';
      return `**${entry.status}** ${timestamp} ${commissioner}`;
    }).join('\n');
    
    embed.addFields({ name: 'Recent Status Changes', value: historyText, inline: false });
  }

  // Action buttons based on status
  const buttons = new ActionRowBuilder();
  
  if (transaction.status === TRANSACTION_STATUS.PENDING) {
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId(`submit_payment_${transaction.id}`)
        .setLabel('💳 Submit Payment Proof')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`cancel_transaction_${transaction.id}`)
        .setLabel('❌ Cancel')
        .setStyle(ButtonStyle.Danger)
    );
  }

  const response = { embeds: [embed] };
  if (buttons.components.length > 0) {
    response.components = [buttons];
  }

  await interaction.reply(response);
}

async function showPurchaseHistory(interaction, userId, statusFilter) {
  const userTransactions = await transactionManager.getTransactionsByUser(userId);
  
  if (userTransactions.length === 0) {
    const embed = new EmbedBuilder()
      .setTitle('🛒 My Purchases')
      .setDescription('You haven\'t made any purchases yet!')
      .setColor(0x666666)
      .addFields({
        name: 'Get Started',
        value: 'Use `/shop` to browse available items, or `/devshop` for development packages.',
        inline: false
      });
    
    return await interaction.reply({ embeds: [embed] });
  }

  // Filter transactions
  let filteredTransactions = userTransactions;
  if (statusFilter !== 'all') {
    filteredTransactions = userTransactions.filter(t => t.status === statusFilter);
  }

  // Sort by creation date (newest first)
  filteredTransactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const embed = new EmbedBuilder()
    .setTitle('🛒 My Purchases')
    .setColor(0x0066cc);

  if (filteredTransactions.length === 0) {
    embed.setDescription(`No transactions found with status: ${statusFilter}`);
    return await interaction.reply({ embeds: [embed] });
  }

  // Summary statistics
  const statusCounts = {};
  userTransactions.forEach(t => {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
  });

  const totalSpent = userTransactions
    .filter(t => t.status === TRANSACTION_STATUS.COMPLETED && t.price > 0)
    .reduce((sum, t) => sum + t.price, 0);

  const summaryText = [
    `**Total Purchases:** ${userTransactions.length}`,
    `**Completed:** ${statusCounts[TRANSACTION_STATUS.COMPLETED] || 0}`,
    `**Pending:** ${statusCounts[TRANSACTION_STATUS.PENDING] || 0}`,
    `**In Progress:** ${(statusCounts[TRANSACTION_STATUS.PAYMENT_SUBMITTED] || 0) + (statusCounts[TRANSACTION_STATUS.PAYMENT_VERIFIED] || 0) + (statusCounts[TRANSACTION_STATUS.IMPLEMENTING] || 0)}`,
    totalSpent > 0 ? `**Total Spent:** $${totalSpent}` : ''
  ].filter(text => text).join(' • ');

  embed.setDescription(summaryText);

  // Show up to 10 transactions
  const displayTransactions = filteredTransactions.slice(0, 10);
  
  for (const transaction of displayTransactions) {
    const formatted = transactionManager.formatTransactionForDisplay(transaction);
    
    let fieldValue = [
      `**Status:** ${formatted.statusEmoji} ${transaction.status}`,
      `**Price:** ${formatted.formattedPrice}`,
      `**Created:** ${formatted.timeAgo}`
    ];

    if (transaction.teamId) {
      fieldValue.push(`**Team:** ${transaction.teamId}`);
    }

    if (transaction.playerName) {
      fieldValue.push(`**Player:** ${transaction.playerName}`);
    }

    // Add next action hint
    const nextAction = getNextActionHint(transaction.status);
    if (nextAction) {
      fieldValue.push(`**Next:** ${nextAction}`);
    }

    embed.addFields({
      name: `${formatted.shortId} - ${transaction.itemLabel}`,
      value: fieldValue.join('\n'),
      inline: true
    });
  }

  if (filteredTransactions.length > 10) {
    embed.setFooter({ 
      text: `Showing 10 of ${filteredTransactions.length} transactions. Use transaction-id option to view specific details.` 
    });
  }

  // Action buttons
  const buttons = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId('refresh_purchases')
        .setLabel('🔄 Refresh')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('filter_pending')
        .setLabel('⏳ Show Pending')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('filter_completed')
        .setLabel('✅ Show Completed')
        .setStyle(ButtonStyle.Success)
    );

  await interaction.reply({ 
    embeds: [embed],
    components: [buttons]
  });
}

function getStatusColor(status) {
  const colors = {
    [TRANSACTION_STATUS.PENDING]: 0xffa500,        // Orange
    [TRANSACTION_STATUS.PAYMENT_SUBMITTED]: 0x00bfff,  // Deep sky blue
    [TRANSACTION_STATUS.PAYMENT_VERIFIED]: 0x32cd32,   // Lime green
    [TRANSACTION_STATUS.IMPLEMENTING]: 0x1e90ff,       // Dodger blue
    [TRANSACTION_STATUS.COMPLETED]: 0x00ff00,          // Green
    [TRANSACTION_STATUS.CANCELLED]: 0xff0000,          // Red
    [TRANSACTION_STATUS.REFUNDED]: 0xff6347            // Tomato
  };
  return colors[status] || 0x666666;
}

function getNextActionHint(status) {
  const hints = {
    [TRANSACTION_STATUS.PENDING]: '💳 Submit payment proof',
    [TRANSACTION_STATUS.PAYMENT_SUBMITTED]: '⏳ Awaiting payment verification',
    [TRANSACTION_STATUS.PAYMENT_VERIFIED]: '⚙️ Implementation in progress',
    [TRANSACTION_STATUS.IMPLEMENTING]: '⌛ Being implemented in-game',
    [TRANSACTION_STATUS.COMPLETED]: '🎉 Complete!',
    [TRANSACTION_STATUS.CANCELLED]: '❌ Cancelled',
    [TRANSACTION_STATUS.REFUNDED]: '💸 Refunded'
  };
  return hints[status] || null;
}