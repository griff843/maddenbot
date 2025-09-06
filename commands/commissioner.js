const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, PermissionFlagsBits } = require('discord.js');
const { TransactionManager, TRANSACTION_STATUS } = require('../data/transaction-manager.js');

const transactionManager = new TransactionManager();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('commissioner')
    .setDescription('Commissioner management commands')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(subcommand =>
      subcommand
        .setName('pending-payments')
        .setDescription('View transactions awaiting payment verification')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('pending-implementations')
        .setDescription('View verified transactions awaiting implementation')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('audit-trail')
        .setDescription('View audit log for transactions')
        .addStringOption(option =>
          option.setName('transaction-id')
            .setDescription('Specific transaction ID to audit (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('verify-payment')
        .setDescription('Verify a submitted payment')
        .addStringOption(option =>
          option.setName('transaction-id')
            .setDescription('Transaction ID to verify')
            .setRequired(true)
        )
        .addStringOption(option =>
          option.setName('notes')
            .setDescription('Verification notes (optional)')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('mark-implementing')
        .setDescription('Mark transaction as being implemented')
        .addStringOption(option =>
          option.setName('transaction-id')
            .setDescription('Transaction ID to mark as implementing')
            .setRequired(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('complete-transaction')
        .setDescription('Mark transaction as completed')
        .addStringOption(option =>
          option.setName('transaction-id')
            .setDescription('Transaction ID to complete')
            .setRequired(true)
        )
        .addStringOption(option =>
          option.setName('notes')
            .setDescription('Implementation notes')
            .setRequired(false)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('create-rollback')
        .setDescription('Create rollback for a completed transaction')
        .addStringOption(option =>
          option.setName('transaction-id')
            .setDescription('Transaction ID to rollback')
            .setRequired(true)
        )
        .addStringOption(option =>
          option.setName('reason')
            .setDescription('Reason for rollback')
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    const subcommand = interaction.options.getSubcommand();
    
    try {
      switch (subcommand) {
        case 'pending-payments':
          await handlePendingPayments(interaction);
          break;
        case 'pending-implementations':
          await handlePendingImplementations(interaction);
          break;
        case 'audit-trail':
          await handleAuditTrail(interaction);
          break;
        case 'verify-payment':
          await handleVerifyPayment(interaction);
          break;
        case 'mark-implementing':
          await handleMarkImplementing(interaction);
          break;
        case 'complete-transaction':
          await handleCompleteTransaction(interaction);
          break;
        case 'create-rollback':
          await handleCreateRollback(interaction);
          break;
      }
    } catch (error) {
      console.error('Commissioner command error:', error);
      await interaction.reply({
        content: `❌ Error: ${error.message}`,
        ephemeral: true
      });
    }
  }
};

async function handlePendingPayments(interaction) {
  const pendingPayments = await transactionManager.getPendingPayments();
  
  if (pendingPayments.length === 0) {
    const embed = new EmbedBuilder()
      .setTitle('💳 Pending Payment Verifications')
      .setDescription('No payments awaiting verification.')
      .setColor(0x00ff00);
    
    return await interaction.reply({ embeds: [embed] });
  }

  const embed = new EmbedBuilder()
    .setTitle('💳 Pending Payment Verifications')
    .setDescription(`${pendingPayments.length} transaction(s) awaiting payment verification`)
    .setColor(0xff9900);

  // Show up to 5 transactions in detail
  const displayTransactions = pendingPayments.slice(0, 5);
  
  for (const transaction of displayTransactions) {
    const formatted = transactionManager.formatTransactionForDisplay(transaction);
    const paymentProof = transaction.paymentProofUrl ? `[View Proof](${transaction.paymentProofUrl})` : 'No proof uploaded';
    
    embed.addFields({
      name: `${formatted.statusEmoji} ${formatted.shortId} - ${formatted.itemLabel}`,
      value: `**Player:** <@${transaction.userId}>\n**Price:** ${formatted.formattedPrice}\n**Payment:** ${transaction.paymentMethod || 'Unknown'}\n**Proof:** ${paymentProof}\n**Created:** ${formatted.timeAgo}`,
      inline: true
    });
  }

  if (pendingPayments.length > 5) {
    embed.setFooter({ text: `Showing 5 of ${pendingPayments.length} pending payments. Use audit-trail for full list.` });
  }

  // Add action buttons for quick actions
  const buttons = new ActionRowBuilder();
  if (pendingPayments.length > 0) {
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId('refresh_pending_payments')
        .setLabel('🔄 Refresh')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('bulk_verify_payments')
        .setLabel('✅ Bulk Verify')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(pendingPayments.length === 0)
    );
  }

  const response = { embeds: [embed] };
  if (buttons.components.length > 0) {
    response.components = [buttons];
  }

  await interaction.reply(response);
}

async function handlePendingImplementations(interaction) {
  const pendingImplementations = await transactionManager.getPendingImplementations();
  
  if (pendingImplementations.length === 0) {
    const embed = new EmbedBuilder()
      .setTitle('⚙️ Pending Implementations')
      .setDescription('No verified transactions awaiting implementation.')
      .setColor(0x00ff00);
    
    return await interaction.reply({ embeds: [embed] });
  }

  const embed = new EmbedBuilder()
    .setTitle('⚙️ Pending Implementations')
    .setDescription(`${pendingImplementations.length} verified transaction(s) awaiting implementation`)
    .setColor(0x0099ff);

  // Group by status
  const verified = pendingImplementations.filter(t => t.status === TRANSACTION_STATUS.PAYMENT_VERIFIED);
  const implementing = pendingImplementations.filter(t => t.status === TRANSACTION_STATUS.IMPLEMENTING);

  if (verified.length > 0) {
    embed.addFields({
      name: '✅ Payment Verified (Ready for Implementation)',
      value: verified.map(t => {
        const formatted = transactionManager.formatTransactionForDisplay(t);
        return `**${formatted.shortId}** - ${t.itemLabel} (<@${t.userId}>) - ${formatted.formattedPrice}`;
      }).slice(0, 5).join('\n') + (verified.length > 5 ? `\n... and ${verified.length - 5} more` : ''),
      inline: false
    });
  }

  if (implementing.length > 0) {
    embed.addFields({
      name: '⚙️ Currently Implementing',
      value: implementing.map(t => {
        const formatted = transactionManager.formatTransactionForDisplay(t);
        const commissioner = t.implementingCommissioner ? `<@${t.implementingCommissioner}>` : 'Unassigned';
        return `**${formatted.shortId}** - ${t.itemLabel} (<@${t.userId}>) - ${commissioner}`;
      }).slice(0, 5).join('\n') + (implementing.length > 5 ? `\n... and ${implementing.length - 5} more` : ''),
      inline: false
    });
  }

  const buttons = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId('refresh_pending_implementations')
        .setLabel('🔄 Refresh')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('assign_implementations')
        .setLabel('👷 Assign to Me')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(verified.length === 0)
    );

  await interaction.reply({ 
    embeds: [embed],
    components: [buttons]
  });
}

async function handleAuditTrail(interaction) {
  const transactionId = interaction.options.getString('transaction-id');
  const auditLog = await transactionManager.getAuditLog(transactionId, 20);
  
  if (auditLog.length === 0) {
    const embed = new EmbedBuilder()
      .setTitle('📋 Audit Trail')
      .setDescription(transactionId ? `No audit entries found for transaction ${transactionId}` : 'No audit entries found.')
      .setColor(0x666666);
    
    return await interaction.reply({ embeds: [embed] });
  }

  const embed = new EmbedBuilder()
    .setTitle('📋 Audit Trail')
    .setDescription(transactionId ? `Showing audit trail for transaction ${transactionId}` : `Showing last ${Math.min(auditLog.length, 20)} audit entries`)
    .setColor(0x0066cc);

  for (const entry of auditLog.slice(0, 10)) {
    const timestamp = new Date(entry.timestamp).toLocaleString();
    const commissioner = entry.commissionerId ? `<@${entry.commissionerId}>` : 'System';
    const user = entry.userId ? `<@${entry.userId}>` : 'Unknown';
    
    embed.addFields({
      name: `${entry.action} - ${entry.transactionId ? entry.transactionId.slice(0, 8) : 'N/A'}`,
      value: `**When:** ${timestamp}\n**Who:** ${commissioner}\n**User:** ${user}\n**Details:** ${entry.details}`,
      inline: true
    });
  }

  if (auditLog.length > 10) {
    embed.setFooter({ text: `Showing 10 of ${auditLog.length} entries` });
  }

  await interaction.reply({ embeds: [embed] });
}

async function handleVerifyPayment(interaction) {
  const transactionId = interaction.options.getString('transaction-id');
  const notes = interaction.options.getString('notes');
  const commissionerId = interaction.user.id;

  const transaction = await transactionManager.getTransactionById(transactionId);
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (transaction.status !== TRANSACTION_STATUS.PAYMENT_SUBMITTED) {
    return await interaction.reply({
      content: `❌ Transaction is in ${transaction.status} status and cannot be verified.`,
      ephemeral: true
    });
  }

  const updatedTransaction = await transactionManager.updateTransactionStatus(
    transactionId,
    TRANSACTION_STATUS.PAYMENT_VERIFIED,
    commissionerId,
    notes
  );

  const embed = new EmbedBuilder()
    .setTitle('✅ Payment Verified')
    .setDescription(`Transaction ${transactionId.slice(0, 8)} has been verified and is ready for implementation.`)
    .setColor(0x00ff00)
    .addFields(
      { name: 'Item', value: transaction.itemLabel, inline: true },
      { name: 'Player', value: `<@${transaction.userId}>`, inline: true },
      { name: 'Price', value: `$${transaction.price}`, inline: true }
    );

  if (notes) {
    embed.addFields({ name: 'Notes', value: notes, inline: false });
  }

  // Notify the player
  try {
    const user = await interaction.client.users.fetch(transaction.userId);
    const playerNotification = new EmbedBuilder()
      .setTitle('💳 Payment Verified!')
      .setDescription(`Your payment for **${transaction.itemLabel}** has been verified by a commissioner.`)
      .setColor(0x00ff00)
      .addFields(
        { name: 'Transaction ID', value: transactionId.slice(0, 8), inline: true },
        { name: 'Next Step', value: 'Your purchase will be implemented in-game shortly.', inline: false }
      );

    await user.send({ embeds: [playerNotification] });
  } catch (error) {
    console.log('Could not DM player:', error.message);
  }

  await interaction.reply({ embeds: [embed] });
}

async function handleMarkImplementing(interaction) {
  const transactionId = interaction.options.getString('transaction-id');
  const commissionerId = interaction.user.id;

  const transaction = await transactionManager.getTransactionById(transactionId);
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (transaction.status !== TRANSACTION_STATUS.PAYMENT_VERIFIED) {
    return await interaction.reply({
      content: `❌ Transaction must be payment verified to mark as implementing. Current status: ${transaction.status}`,
      ephemeral: true
    });
  }

  const updatedTransaction = await transactionManager.updateTransactionStatus(
    transactionId,
    TRANSACTION_STATUS.IMPLEMENTING,
    commissionerId,
    `Implementation started by <@${commissionerId}>`
  );

  const embed = new EmbedBuilder()
    .setTitle('⚙️ Implementation Started')
    .setDescription(`Transaction ${transactionId.slice(0, 8)} is now being implemented.`)
    .setColor(0x0099ff)
    .addFields(
      { name: 'Item', value: transaction.itemLabel, inline: true },
      { name: 'Player', value: `<@${transaction.userId}>`, inline: true },
      { name: 'Commissioner', value: `<@${commissionerId}>`, inline: true }
    );

  await interaction.reply({ embeds: [embed] });
}

async function handleCompleteTransaction(interaction) {
  const transactionId = interaction.options.getString('transaction-id');
  const notes = interaction.options.getString('notes');
  const commissionerId = interaction.user.id;

  const transaction = await transactionManager.getTransactionById(transactionId);
  if (!transaction) {
    return await interaction.reply({
      content: '❌ Transaction not found.',
      ephemeral: true
    });
  }

  if (![TRANSACTION_STATUS.PAYMENT_VERIFIED, TRANSACTION_STATUS.IMPLEMENTING].includes(transaction.status)) {
    return await interaction.reply({
      content: `❌ Transaction must be payment verified or implementing to complete. Current status: ${transaction.status}`,
      ephemeral: true
    });
  }

  const updatedTransaction = await transactionManager.updateTransactionStatus(
    transactionId,
    TRANSACTION_STATUS.COMPLETED,
    commissionerId,
    notes
  );

  const embed = new EmbedBuilder()
    .setTitle('🎉 Transaction Completed!')
    .setDescription(`Transaction ${transactionId.slice(0, 8)} has been successfully implemented.`)
    .setColor(0x00ff00)
    .addFields(
      { name: 'Item', value: transaction.itemLabel, inline: true },
      { name: 'Player', value: `<@${transaction.userId}>`, inline: true },
      { name: 'Implemented By', value: `<@${commissionerId}>`, inline: true }
    );

  if (notes) {
    embed.addFields({ name: 'Implementation Notes', value: notes, inline: false });
  }

  // Notify the player
  try {
    const user = await interaction.client.users.fetch(transaction.userId);
    const playerNotification = new EmbedBuilder()
      .setTitle('🎉 Purchase Complete!')
      .setDescription(`Your purchase of **${transaction.itemLabel}** has been implemented in-game!`)
      .setColor(0x00ff00)
      .addFields(
        { name: 'Transaction ID', value: transactionId.slice(0, 8), inline: true }
      );

    if (notes) {
      playerNotification.addFields({ name: 'Notes', value: notes, inline: false });
    }

    await user.send({ embeds: [playerNotification] });
  } catch (error) {
    console.log('Could not DM player:', error.message);
  }

  await interaction.reply({ embeds: [embed] });
}

async function handleCreateRollback(interaction) {
  const transactionId = interaction.options.getString('transaction-id');
  const reason = interaction.options.getString('reason');
  const commissionerId = interaction.user.id;

  try {
    const rollbackTransaction = await transactionManager.createRollbackTransaction(
      transactionId,
      commissionerId,
      reason
    );

    const embed = new EmbedBuilder()
      .setTitle('↩️ Rollback Created')
      .setDescription(`Rollback transaction created for ${transactionId.slice(0, 8)}`)
      .setColor(0xff6600)
      .addFields(
        { name: 'Rollback ID', value: rollbackTransaction.id.slice(0, 8), inline: true },
        { name: 'Original Transaction', value: transactionId.slice(0, 8), inline: true },
        { name: 'Reason', value: reason, inline: false },
        { name: 'Created By', value: `<@${commissionerId}>`, inline: true }
      );

    await interaction.reply({ embeds: [embed] });
  } catch (error) {
    await interaction.reply({
      content: `❌ Failed to create rollback: ${error.message}`,
      ephemeral: true
    });
  }
}