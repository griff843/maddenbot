const { EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { TransactionManager, TRANSACTION_STATUS } = require('../data/transaction-manager.js');

const transactionManager = new TransactionManager();

async function handleTransactionButtons(interaction) {
  if (!interaction.isButton()) return false;
  
  const customId = interaction.customId;
  
  // Handle submit payment buttons
  if (customId.startsWith('submit_payment_')) {
    const transactionId = customId.replace('submit_payment_', '');
    await handleSubmitPaymentButton(interaction, transactionId);
    return true;
  }
  
  // Handle view transaction buttons  
  if (customId.startsWith('view_transaction_')) {
    const transactionId = customId.replace('view_transaction_', '');
    await handleViewTransactionButton(interaction, transactionId);
    return true;
  }

  // Handle my-purchases filter buttons
  if (customId === 'refresh_purchases') {
    await handleRefreshPurchases(interaction);
    return true;
  }

  if (customId === 'filter_pending') {
    await handleFilterPurchases(interaction, 'PENDING');
    return true;
  }

  if (customId === 'filter_completed') {
    await handleFilterPurchases(interaction, 'COMPLETED');
    return true;
  }

  // Handle commissioner dashboard buttons
  if (customId === 'refresh_pending_payments') {
    await handleRefreshCommissionerView(interaction, 'payments');
    return true;
  }

  if (customId === 'refresh_pending_implementations') {
    await handleRefreshCommissionerView(interaction, 'implementations');
    return true;
  }

  return false;
}

async function handleSubmitPaymentButton(interaction, transactionId) {
  const transaction = await transactionManager.getTransactionById(transactionId);
  
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (transaction.userId !== interaction.user.id) {
    return await interaction.reply({
      content: '❌ You can only submit payment proof for your own transactions.',
      ephemeral: true
    });
  }

  if (transaction.status !== TRANSACTION_STATUS.PENDING) {
    return await interaction.reply({
      content: `❌ Cannot submit payment proof. Transaction status: ${transaction.status}`,
      ephemeral: true
    });
  }

  // Create modal for payment proof submission
  const modal = new ModalBuilder()
    .setCustomId(`payment_proof_${transactionId}`)
    .setTitle('Submit Payment Proof');

  const paymentMethodInput = new TextInputBuilder()
    .setCustomId('payment_method')
    .setLabel('Payment Method (PayPal, CashApp, Venmo, etc.)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(50);

  const proofUrlInput = new TextInputBuilder()
    .setCustomId('proof_url')
    .setLabel('Payment Proof URL (screenshot/receipt link)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setPlaceholder('https://imgur.com/abc123 or Discord attachment link');

  const notesInput = new TextInputBuilder()
    .setCustomId('notes')
    .setLabel('Additional Notes (optional)')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(500)
    .setPlaceholder('Any additional information about your payment...');

  const firstActionRow = new ActionRowBuilder().addComponents(paymentMethodInput);
  const secondActionRow = new ActionRowBuilder().addComponents(proofUrlInput);
  const thirdActionRow = new ActionRowBuilder().addComponents(notesInput);

  modal.addComponents(firstActionRow, secondActionRow, thirdActionRow);

  await interaction.showModal(modal);
}

async function handleViewTransactionButton(interaction, transactionId) {
  const transaction = await transactionManager.getTransactionById(transactionId);
  
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (transaction.userId !== interaction.user.id) {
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
    { name: 'Created', value: `<t:${Math.floor(new Date(transaction.createdAt).getTime() / 1000)}:F>`, inline: true }
  );

  // Add next action hint
  const nextAction = getNextActionHint(transaction.status);
  if (nextAction) {
    embed.addFields({ name: 'Next Action', value: nextAction, inline: false });
  }

  const buttons = new ActionRowBuilder();
  
  if (transaction.status === TRANSACTION_STATUS.PENDING) {
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId(`submit_payment_${transaction.id}`)
        .setLabel('💳 Submit Payment Proof')
        .setStyle(ButtonStyle.Primary)
    );
  }

  const response = { embeds: [embed], ephemeral: true };
  if (buttons.components.length > 0) {
    response.components = [buttons];
  }

  await interaction.reply(response);
}

async function handleRefreshPurchases(interaction) {
  // Re-run the my-purchases command logic
  const userId = interaction.user.id;
  const userTransactions = await transactionManager.getTransactionsByUser(userId);
  
  if (userTransactions.length === 0) {
    const embed = new EmbedBuilder()
      .setTitle('🛒 My Purchases')
      .setDescription('You haven\'t made any purchases yet!')
      .setColor(0x666666);
    
    return await interaction.update({ embeds: [embed], components: [] });
  }

  // Rebuild the purchases display
  userTransactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const embed = new EmbedBuilder()
    .setTitle('🛒 My Purchases (Refreshed)')
    .setColor(0x0066cc);

  // Show summary
  const statusCounts = {};
  userTransactions.forEach(t => {
    statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
  });

  const summaryText = [
    `**Total:** ${userTransactions.length}`,
    `**Completed:** ${statusCounts[TRANSACTION_STATUS.COMPLETED] || 0}`,
    `**Pending:** ${statusCounts[TRANSACTION_STATUS.PENDING] || 0}`,
    `**In Progress:** ${(statusCounts[TRANSACTION_STATUS.PAYMENT_SUBMITTED] || 0) + (statusCounts[TRANSACTION_STATUS.PAYMENT_VERIFIED] || 0) + (statusCounts[TRANSACTION_STATUS.IMPLEMENTING] || 0)}`
  ].join(' • ');

  embed.setDescription(summaryText);

  // Show recent transactions
  const recent = userTransactions.slice(0, 5);
  for (const transaction of recent) {
    const formatted = transactionManager.formatTransactionForDisplay(transaction);
    embed.addFields({
      name: `${formatted.statusEmoji} ${formatted.shortId} - ${transaction.itemLabel}`,
      value: `**Status:** ${transaction.status}\n**Price:** ${formatted.formattedPrice}\n**Created:** ${formatted.timeAgo}`,
      inline: true
    });
  }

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

  await interaction.update({ embeds: [embed], components: [buttons] });
}

async function handleFilterPurchases(interaction, status) {
  const userId = interaction.user.id;
  const userTransactions = await transactionManager.getTransactionsByUser(userId);
  const filteredTransactions = userTransactions.filter(t => t.status === status);

  const embed = new EmbedBuilder()
    .setTitle(`🛒 My Purchases - ${status}`)
    .setColor(getStatusColor(status));

  if (filteredTransactions.length === 0) {
    embed.setDescription(`No ${status.toLowerCase()} transactions found.`);
    return await interaction.update({ embeds: [embed] });
  }

  filteredTransactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  embed.setDescription(`Found ${filteredTransactions.length} ${status.toLowerCase()} transaction(s)`);

  const displayTransactions = filteredTransactions.slice(0, 10);
  for (const transaction of displayTransactions) {
    const formatted = transactionManager.formatTransactionForDisplay(transaction);
    embed.addFields({
      name: `${formatted.shortId} - ${transaction.itemLabel}`,
      value: `**Price:** ${formatted.formattedPrice}\n**Created:** ${formatted.timeAgo}${transaction.playerName ? `\n**Player:** ${transaction.playerName}` : ''}`,
      inline: true
    });
  }

  const buttons = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId('refresh_purchases')
        .setLabel('🔄 Back to All')
        .setStyle(ButtonStyle.Secondary)
    );

  await interaction.update({ embeds: [embed], components: [buttons] });
}

async function handleRefreshCommissionerView(interaction, viewType) {
  // This would refresh the commissioner dashboard
  // Implementation depends on how the commissioner command is structured
  await interaction.reply({
    content: '🔄 Dashboard refreshed! Use the commissioner commands to see updated data.',
    ephemeral: true
  });
}

// Modal submission handler
async function handlePaymentProofModal(interaction) {
  if (!interaction.isModalSubmit()) return false;
  
  if (!interaction.customId.startsWith('payment_proof_')) return false;

  const transactionId = interaction.customId.replace('payment_proof_', '');
  const paymentMethod = interaction.fields.getTextInputValue('payment_method');
  const proofUrl = interaction.fields.getTextInputValue('proof_url');
  const notes = interaction.fields.getTextInputValue('notes') || null;

  try {
    // Validate URL
    if (!isValidUrl(proofUrl)) {
      return await interaction.reply({
        content: '❌ Please provide a valid URL for your payment proof.',
        ephemeral: true
      });
    }

    // Get and validate transaction
    const transaction = await transactionManager.getTransactionById(transactionId);
    if (!transaction || transaction.userId !== interaction.user.id) {
      return await interaction.reply({
        content: '❌ Transaction not found or access denied.',
        ephemeral: true
      });
    }

    // Update transaction with payment proof
    const updatedTransaction = await transactionManager.addPaymentProof(
      transactionId,
      proofUrl,
      paymentMethod,
      interaction.user.id
    );

    const embed = new EmbedBuilder()
      .setTitle('💳 Payment Proof Submitted!')
      .setDescription('Your payment proof has been submitted successfully.')
      .setColor(0x00bfff)
      .addFields(
        { name: 'Transaction ID', value: transactionId.slice(0, 8), inline: true },
        { name: 'Item', value: transaction.itemLabel, inline: true },
        { name: 'Payment Method', value: paymentMethod, inline: true },
        { name: 'Status', value: '⏳ Awaiting Verification', inline: false }
      );

    if (notes) {
      embed.addFields({ name: 'Your Notes', value: notes, inline: false });
    }

    embed.addFields({
      name: 'What\'s Next?',
      value: 'Commissioners will review your payment and notify you when verified.',
      inline: false
    });

    await interaction.reply({ embeds: [embed], ephemeral: true });

    // Notify commissioners (implement notification logic here)
    await notifyCommissioners(interaction, updatedTransaction, proofUrl, paymentMethod, notes);

  } catch (error) {
    console.error('Payment proof modal error:', error);
    await interaction.reply({
      content: '❌ Failed to submit payment proof. Please try again.',
      ephemeral: true
    });
  }

  return true;
}

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function getStatusColor(status) {
  const colors = {
    [TRANSACTION_STATUS.PENDING]: 0xffa500,
    [TRANSACTION_STATUS.PAYMENT_SUBMITTED]: 0x00bfff,
    [TRANSACTION_STATUS.PAYMENT_VERIFIED]: 0x32cd32,
    [TRANSACTION_STATUS.IMPLEMENTING]: 0x1e90ff,
    [TRANSACTION_STATUS.COMPLETED]: 0x00ff00,
    [TRANSACTION_STATUS.CANCELLED]: 0xff0000
  };
  return colors[status] || 0x666666;
}

function getNextActionHint(status) {
  const hints = {
    [TRANSACTION_STATUS.PENDING]: '💳 Submit payment proof',
    [TRANSACTION_STATUS.PAYMENT_SUBMITTED]: '⏳ Awaiting payment verification',
    [TRANSACTION_STATUS.PAYMENT_VERIFIED]: '⚙️ Implementation in progress',
    [TRANSACTION_STATUS.IMPLEMENTING]: '⌛ Being implemented in-game',
    [TRANSACTION_STATUS.COMPLETED]: '🎉 Complete!'
  };
  return hints[status] || null;
}

async function notifyCommissioners(interaction, transaction, proofUrl, paymentMethod, notes) {
  try {
    const guild = interaction.guild;
    const commissionerRole = guild.roles.cache.find(role => 
      role.name.toLowerCase().includes('commissioner') || 
      role.name.toLowerCase().includes('admin')
    );

    if (commissionerRole) {
      const embed = new EmbedBuilder()
        .setTitle('🔔 New Payment Proof Submitted')
        .setColor(0xff9900)
        .addFields(
          { name: 'Player', value: `<@${transaction.userId}>`, inline: true },
          { name: 'Transaction', value: transaction.id.slice(0, 8), inline: true },
          { name: 'Item', value: transaction.itemLabel, inline: true },
          { name: 'Price', value: `$${transaction.price}`, inline: true },
          { name: 'Method', value: paymentMethod, inline: true },
          { name: 'Proof', value: `[View](${proofUrl})`, inline: true }
        );

      if (notes) {
        embed.addFields({ name: 'Notes', value: notes, inline: false });
      }

      const commissonersChannel = guild.channels.cache.find(channel => 
        channel.name.includes('commissioner') || channel.name.includes('admin')
      );

      if (commissonersChannel) {
        await commissonersChannel.send({
          content: `${commissionerRole} - Payment verification needed!`,
          embeds: [embed]
        });
      }
    }
  } catch (error) {
    console.error('Commissioner notification failed:', error);
  }
}

module.exports = {
  handleTransactionButtons,
  handlePaymentProofModal
};