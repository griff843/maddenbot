const { SlashCommandBuilder, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { TransactionManager, TRANSACTION_STATUS } = require('../data/transaction-manager.js');

const transactionManager = new TransactionManager();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('submit-payment')
    .setDescription('Submit payment proof for a transaction')
    .addStringOption(option =>
      option.setName('transaction-id')
        .setDescription('Transaction ID (from /my-purchases)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('payment-method')
        .setDescription('How you paid')
        .addChoices(
          { name: 'PayPal', value: 'PayPal' },
          { name: 'CashApp', value: 'CashApp' },
          { name: 'Venmo', value: 'Venmo' },
          { name: 'Zelle', value: 'Zelle' },
          { name: 'Bank Transfer', value: 'Bank Transfer' },
          { name: 'Crypto', value: 'Crypto' },
          { name: 'Other', value: 'Other' }
        )
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('proof-url')
        .setDescription('Screenshot/receipt URL (Discord attachment link, Imgur, etc.)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('notes')
        .setDescription('Additional notes about the payment')
        .setRequired(false)
    ),

  async execute(interaction) {
    const transactionId = interaction.options.getString('transaction-id');
    const paymentMethod = interaction.options.getString('payment-method');
    const proofUrl = interaction.options.getString('proof-url');
    const notes = interaction.options.getString('notes');
    const userId = interaction.user.id;

    try {
      // Get transaction and validate ownership
      const transaction = await transactionManager.getTransactionById(transactionId);
      
      if (!transaction) {
        return await interaction.reply({
          content: '❌ Transaction not found. Please check your transaction ID.',
          ephemeral: true
        });
      }

      if (transaction.userId !== userId) {
        return await interaction.reply({
          content: '❌ You can only submit payment proof for your own transactions.',
          ephemeral: true
        });
      }

      if (transaction.status !== TRANSACTION_STATUS.PENDING) {
        return await interaction.reply({
          content: `❌ Cannot submit payment proof. Transaction status is: ${transaction.status}`,
          ephemeral: true
        });
      }

      // Validate URL format
      if (!isValidUrl(proofUrl)) {
        return await interaction.reply({
          content: '❌ Please provide a valid URL for your payment proof (must start with http:// or https://)',
          ephemeral: true
        });
      }

      // Update transaction with payment proof
      const updatedTransaction = await transactionManager.addPaymentProof(
        transactionId, 
        proofUrl, 
        paymentMethod, 
        userId
      );

      // Create success embed
      const embed = new EmbedBuilder()
        .setTitle('💳 Payment Proof Submitted!')
        .setDescription('Your payment proof has been submitted and is awaiting commissioner verification.')
        .setColor(0x00bfff)
        .addFields(
          { name: 'Transaction ID', value: transactionId.slice(0, 8), inline: true },
          { name: 'Item', value: transaction.itemLabel, inline: true },
          { name: 'Price', value: `$${transaction.price}`, inline: true },
          { name: 'Payment Method', value: paymentMethod, inline: true },
          { name: 'Proof Submitted', value: `[View Proof](${proofUrl})`, inline: true },
          { name: 'Status', value: '⏳ Awaiting Verification', inline: true }
        );

      if (notes) {
        embed.addFields({ name: 'Notes', value: notes, inline: false });
      }

      embed.addFields(
        {
          name: 'What Happens Next',
          value: '• Commissioners will review your payment proof\n• You\'ll receive a DM when payment is verified\n• Your upgrade will then be implemented in-game',
          inline: false
        },
        {
          name: 'Track Progress',
          value: 'Use `/my-purchases` to check your transaction status anytime',
          inline: false
        }
      );

      // Notify commissioners
      await notifyCommissioners(interaction, updatedTransaction, proofUrl, paymentMethod, notes);

      await interaction.reply({ 
        embeds: [embed],
        ephemeral: true 
      });

    } catch (error) {
      console.error('Submit payment error:', error);
      await interaction.reply({
        content: '❌ An error occurred while submitting your payment proof. Please try again.',
        ephemeral: true
      });
    }
  }
};

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

async function notifyCommissioners(interaction, transaction, proofUrl, paymentMethod, notes) {
  try {
    // Find commissioners channel or use a default notification method
    const guild = interaction.guild;
    
    // Try to find commissioner role members
    const commissionerRole = guild.roles.cache.find(role => 
      role.name.toLowerCase().includes('commissioner') || 
      role.name.toLowerCase().includes('admin')
    );

    if (commissionerRole) {
      const embed = new EmbedBuilder()
        .setTitle('🔔 Payment Proof Submitted')
        .setDescription(`A player has submitted payment proof and needs verification.`)
        .setColor(0xff9900)
        .addFields(
          { name: 'Player', value: `<@${transaction.userId}>`, inline: true },
          { name: 'Transaction ID', value: transaction.id.slice(0, 8), inline: true },
          { name: 'Item', value: transaction.itemLabel, inline: true },
          { name: 'Price', value: `$${transaction.price}`, inline: true },
          { name: 'Payment Method', value: paymentMethod, inline: true },
          { name: 'Team', value: transaction.teamId || 'N/A', inline: true },
          { name: 'Payment Proof', value: `[View Proof](${proofUrl})`, inline: false }
        );

      if (notes) {
        embed.addFields({ name: 'Player Notes', value: notes, inline: false });
      }

      embed.addFields({
        name: 'Commissioner Actions',
        value: `Use \`/commissioner verify-payment transaction-id:${transaction.id}\` to verify this payment`,
        inline: false
      });

      // Try to send to commissioners channel or DM commissioners
      const commissonersChannel = guild.channels.cache.find(channel => 
        channel.name.includes('commissioner') || 
        channel.name.includes('admin')
      );

      if (commissonersChannel) {
        await commissonersChannel.send({ 
          content: `${commissionerRole} - Payment verification needed!`,
          embeds: [embed] 
        });
      } else {
        // Fallback: DM commissioners directly
        const commissioners = commissionerRole.members;
        for (const [, member] of commissioners) {
          try {
            await member.send({ 
              content: 'Payment verification needed in the Madden bot!',
              embeds: [embed] 
            });
          } catch (dmError) {
            console.log(`Could not DM commissioner ${member.user.tag}:`, dmError.message);
          }
        }
      }
    }
  } catch (notificationError) {
    console.error('Failed to notify commissioners:', notificationError);
    // Don't throw error - payment submission should still succeed
  }
}