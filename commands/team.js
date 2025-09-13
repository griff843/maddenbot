const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const teamService = require('../services/teams');
const biddingService = require('../services/bidding');
const walletService = require('../services/wallet');
const { UnifiedPaymentService, ORDER_TYPE, ORDER_STATUS, PAYMENT_METHOD } = require('../services/payments/unified-payment-service');
const { PendingOrderService } = require('../services/pending-orders');
const { TeamFulfillmentService } = require('../services/team-fulfillment');
const { PaymentApprovalService } = require('../services/payment-approval');
const { tierDisplay, getTierDisplay, getTierColor, teamUtils } = require('../data/teams');
const teamClaimManager = require('../services/team-claim-manager');
const config = require('../config');
const { executeWithSafety, safeDeferReply } = require('../utils/interaction');

module.exports = {
  // Initialize service instances
  unifiedPaymentService: new UnifiedPaymentService(),
  pendingOrderService: new PendingOrderService(),
  teamFulfillmentService: new TeamFulfillmentService(),
  approvalService: new PaymentApprovalService(),
  data: new SlashCommandBuilder()
    .setName('team')
    .setDescription('Team management commands')
    .addSubcommand(subcommand =>
      subcommand
        .setName('store')
        .setDescription('View all teams organized by tier with prices and availability')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('claim')
        .setDescription('Claim a team')
        .addStringOption(option =>
          option
            .setName('team')
            .setDescription('Team name to claim')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('release')
        .setDescription('Release your current team (cannot be undone)')
    ),

  async autocomplete(interaction) {
    const focusedValue = interaction.options.getFocused();
    const allTeams = teamService.getAllTeamsWithStatus();
    
    const availableTeams = [];
    Object.values(allTeams).forEach(tierData => {
      tierData.teams.forEach(team => {
        // Check if team is available AND not being claimed
        const isBeingClaimed = teamClaimManager.isTeamBeingClaimed(team.name);
        if (team.available && !isBeingClaimed && team.name.toLowerCase().includes(focusedValue.toLowerCase())) {
          availableTeams.push({
            name: `${team.name} (${tierData.tierInfo.bidOnly ? 'Bid Only' : '$' + team.price})`,
            value: team.name
          });
        }
      });
    });

    await interaction.respond(availableTeams.slice(0, 25));
  },

  async execute(interaction) {
    const requirements = {
      requireGuild: true,
      requireMember: true
    };

    await executeWithSafety(interaction, async (interaction) => {
      const subcommand = interaction.options.getSubcommand();
      
      switch (subcommand) {
        case 'store':
          await this.showTeamStore(interaction);
          break;
        case 'claim':
          await this.handleClaim(interaction);
          break;
        case 'release':
          await this.handleRelease(interaction);
          break;
        default:
          await interaction.editReply({
            content: '❌ Unknown subcommand.',
            flags: 64
          });
      }
    }, { requirements, flags: 64 });
  },

  async handleClaim(interaction) {
    const teamName = interaction.options.getString('team');
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Check if team exists and get tier
    const tier = teamService.getTeamTier(teamName);
    if (!tier) {
      await interaction.editReply({
        content: '❌ Invalid team name. Please use autocomplete to select a valid team.',
        flags: 64
      });
      return;
    }

    // Check if user already owns a team OR has an active claim/reservation (one-at-a-time validation)
    const currentUserTeam = teamService.getUserTeam(userId);
    const activeClaim = teamClaimManager.getUserActiveClaim(userId);
    
    if (currentUserTeam) {
      await interaction.editReply({
        content: `❌ You already own **${currentUserTeam}**. You can only own one team at a time. Release your current team first if you want to claim a different one.`,
        flags: 64
      });
      return;
    }
    
    if (activeClaim) {
      let statusMessage = '';
      if (activeClaim.status === 'reserved') {
        const challengeTimeRemaining = Math.max(0, activeClaim.challengeDeadline - Date.now());
        const hoursLeft = Math.ceil(challengeTimeRemaining / (1000 * 60 * 60));
        statusMessage = `You have a reserved claim for **${activeClaim.teamName}**. Challenge window ends in ${hoursLeft} hours.`;
      } else if (activeClaim.status === 'pending_payment') {
        const paymentTimeRemaining = teamClaimManager.getClaimTimeRemaining(activeClaim.id);
        const hoursLeft = Math.ceil(paymentTimeRemaining / (1000 * 60 * 60));
        statusMessage = `You have a pending payment for **${activeClaim.teamName}**. You have ${hoursLeft} hours remaining to submit payment.`;
      }
      
      await interaction.editReply({
        content: `❌ ${statusMessage} Complete or cancel that claim first before claiming another team.`,
        flags: 64
      });
      return;
    }

    // Check if team is available (not owned AND not being claimed)
    const isTeamOwned = !teamService.isTeamAvailable(teamName);
    const teamBeingClaimed = teamClaimManager.isTeamBeingClaimed(teamName);
    
    if (isTeamOwned || teamBeingClaimed) {
      let currentOwner = null;
      let pendingClaim = null;
      let errorMessage = '';
      
      if (isTeamOwned) {
        currentOwner = teamService.getTeamOwnership()[teamName]?.ownerId;
        errorMessage = `${teamName} is owned by <@${currentOwner}>`;
      } else if (teamBeingClaimed) {
        pendingClaim = teamClaimManager.getPendingClaimByTeam(teamName);
        currentOwner = pendingClaim.userId; // Treat pending claim owner as current owner for bid war
        if (pendingClaim.status === 'reserved') {
          errorMessage = `${teamName} is currently reserved by <@${pendingClaim.userId}> (challenge window active)`;
        } else {
          errorMessage = `${teamName} is currently being claimed by <@${pendingClaim.userId}> (payment pending)`;
        }
      }
      
      // Check if it's a tier 1 team (bid only)
      const teamTierInfo = teamService.getTierConfig(tier);
      if (teamTierInfo.bidOnly) {
        // Start bid war for Tier 1
        const result = await biddingService.startBidWar(teamName, userId, guild, 'TIER1_BIDDING');
        if (result.success) {
          // Cancel pending claim if bid war starts successfully
          if (pendingClaim) {
            teamClaimManager.cancelClaim(pendingClaim.id);
            console.log(`🔄 Cancelled pending claim ${pendingClaim.id} due to bid war`);
          }
          
          await interaction.editReply({
            content: `🔥 Bid war started for ${teamName}! Check <#${result.threadId}> to participate.`,
            flags: 64
          });
        } else {
          await interaction.editReply({
            content: `❌ Failed to start bid war: ${result.error}`,
            flags: 64
          });
        }
        return;
      }

      // For other tiers, start automatic bid war
      const result = await biddingService.startBidWar(teamName, userId, guild, 'BID_WARS');
      if (result.success) {
        // Handle reservation challenge or cancel pending claim
        if (pendingClaim) {
          if (pendingClaim.status === 'reserved') {
            // Convert reservation to bid war
            await teamClaimManager.startBidWarFromReservation(pendingClaim.id, userId, guild);
            console.log(`⚔️ Converted reservation ${pendingClaim.id} to bid war`);
          } else {
            // Cancel pending payment claim
            teamClaimManager.cancelClaim(pendingClaim.id);
            console.log(`🔄 Cancelled pending claim ${pendingClaim.id} due to bid war`);
          }
        }
        
        const thread = guild.channels.cache.get(result.threadId);
        if (thread) {
          let ownerText;
          if (isTeamOwned) {
            ownerText = `owned by <@${currentOwner}>`;
          } else if (pendingClaim?.status === 'reserved') {
            ownerText = `reserved by <@${currentOwner}>`;
          } else {
            ownerText = `being claimed by <@${currentOwner}>`;
          }
          
          await thread.send(`🔥 **Bid War Started!**\n\n<@${userId}> is challenging for ${teamName} (currently ${ownerText})!\n\nStarting bid: $${result.bidData.startPrice}\nCurrent bidder: <@${userId}>\nMinimum increment: $${result.bidData.minIncrement}\n\nUse \`!75\`, \`!80\`, etc. to bid or \`/bid\` commands!`);
        }
        
        const statusText = isTeamOwned ? `owned by <@${currentOwner}>` : (pendingClaim?.status === 'reserved' ? `reserved by <@${currentOwner}>` : `being claimed by <@${currentOwner}>`);
        await interaction.editReply({
          content: `🔥 ${teamName} is ${statusText}! Bid war started in <#${result.threadId}>`,
          flags: 64
        });
      } else {
        await interaction.editReply({
          content: `❌ ${errorMessage} and cannot start bid war: ${result.error}`,
          flags: 64
        });
      }
      return;
    }

    // Check if it's a Tier 1 team (bid only)
    const claimTierInfo = teamService.getTierConfig(tier);
    if (claimTierInfo.bidOnly) {
      // Start bid war for Tier 1 teams automatically
      const result = await biddingService.startBidWar(teamName, userId, guild, 'TIER1_BIDDING');
      if (result.success) {
        await interaction.editReply({
          content: `🔥 Tier 1 team! Bid war started for **${teamName}**! Check <#${result.threadId}> to participate.`,
          flags: 64
        });
      } else {
        await interaction.editReply({
          content: `❌ Failed to start bid war for ${teamName}: ${result.error}`,
          flags: 64
        });
      }
      return;
    }

    // Get team details
    const tierInfo = teamService.getTierConfig(tier);
    const price = tierInfo.startPrice;
    
    // Start team reservation with 2-hour challenge window (Tier 2-4)
    const reservationResult = await teamClaimManager.startTeamReservation(userId, teamName, price, tier, guild);
    
    if (reservationResult.success) {
      // Show reservation confirmation with challenge window info
      const challengeExpires = Math.floor(reservationResult.challengeDeadline / 1000);
      
      const embed = new EmbedBuilder()
        .setTitle(`🔒 Team Reserved: ${teamName}`)
        .setDescription(`**${teamName}** has been reserved for you!`)
        .addFields(
          { name: '💰 Price', value: `$${price}`, inline: true },
          { name: '🏆 Tier', value: getTierDisplay(tier), inline: true },
          { name: '⏰ Challenge Window', value: `<t:${challengeExpires}:R>`, inline: true },
          { name: '📋 What happens next?', value: `• **2 hours** for others to challenge your claim\n• If unchallenged, you'll have **24 hours** to pay\n• If challenged, a bid war will start`, inline: false }
        )
        .setColor(getTierColor(tier))
        .setFooter({ text: 'You can only have one active claim at a time' });
      
      await interaction.editReply({
        embeds: [embed],
        flags: 64
      });
    } else {
      await interaction.editReply({
        content: `❌ Failed to reserve team: ${reservationResult.error}`,
        flags: 64
      });
    }
  },

  async handleRelease(interaction) {
    const userId = interaction.user.id;
    const guild = interaction.guild;

    // Check if user owns a team
    const currentTeam = teamService.getUserTeam(userId);
    if (!currentTeam) {
      await interaction.editReply({
        content: '❌ You do not currently own any team to release.',
        flags: 64
      });
      return;
    }

    try {
      // Release the team
      const result = await teamService.releaseTeam(userId, guild);
      
      if (result.success) {
        await interaction.editReply({
          content: `✅ You have successfully released **${result.releasedTeam}**. The team is now available for others to claim.`,
          flags: 64
        });
      } else {
        await interaction.editReply({
          content: `❌ Failed to release your team: ${result.error}`,
          flags: 64
        });
      }
    } catch (error) {
      console.error('Error releasing team:', error);
      await interaction.editReply({
        content: '❌ An error occurred while releasing your team. Please try again or contact staff.',
        flags: 64
      });
    }
  },

  async showTeamStore(interaction) {
    try {
      const TeamListService = require('../services/teamListService');
      const embeds = TeamListService.generateTeamStoreEmbeds();
      
      // Discord has a limit of 10 embeds per message
      const maxEmbedsPerMessage = 10;
      
      if (embeds.length <= maxEmbedsPerMessage) {
        await interaction.editReply({
          embeds: embeds,
          flags: 64
        });
      } else {
        // Send embeds in batches if needed
        for (let i = 0; i < embeds.length; i += maxEmbedsPerMessage) {
          const embedBatch = embeds.slice(i, i + maxEmbedsPerMessage);
          if (i === 0) {
            await interaction.editReply({
              embeds: embedBatch,
              flags: 64
            });
          } else {
            await interaction.followUp({
              embeds: embedBatch,
              flags: 64
            });
          }
        }
      }
    } catch (error) {
      console.error('Error displaying team store:', error);
      await interaction.editReply({
        content: '❌ An error occurred while displaying the team store. Please try again.',
        flags: 64
      });
    }
  },

  async showTeamClaimPaymentSelection(interaction, claimData) {
    const { teamName, tier, price, userId, claimId, paymentDeadline } = claimData;
    const { teamUtils } = require('../data/teams');
    const { ShopEmbeds } = require('../utils/shop-embeds');
    
    // Use team branding
    const teamColor = teamUtils.getTeamColor(teamName);
    const teamLogo = teamUtils.getTeamLogo(teamName);
    const embed = new EmbedBuilder()
      .setTitle('⏰ Team Claim - Payment Required')
      .setDescription(`**${teamName}** is now reserved for you!\n\n⚠️ **You have 24 hours to complete payment or the team will be released back to the market.**`)
      .setColor(teamColor)
      .addFields(
        { name: 'Team', value: `${teamName}`, inline: true },
        { name: 'Tier', value: tier, inline: true },
        { name: 'Price', value: `$${price}`, inline: true },
        { name: '⏰ Payment Deadline', value: `<t:${Math.floor(paymentDeadline / 1000)}:R>`, inline: false }
      );

    // Add team logo as thumbnail
    if (teamLogo) {
      embed.setThumbnail(teamLogo);
    }

    // Payment method information
    embed.addFields({
      name: '💰 Payment Options',
      value: [
        '🟢 **PayPal** - Instant processing, automated approval',
        '🟡 **Zelle** - Manual verification, 5-30 min processing',
        '🟡 **Chime Pay Anyone** - Manual verification, 5-30 min processing', 
        '🟡 **Cash App P2P** - Manual verification, 5-30 min processing'
      ].join('\n'),
      inline: false
    });

    if (config.isTestMode()) {
      embed.setFooter({ text: '(TEST MODE) - Unified Team Claim Payment' });
    } else {
      embed.setFooter({ text: 'Select your preferred payment method below' });
    }

    // Create order context for button IDs (team claims use special format with claim ID)
    const orderContext = `TEAM_CLAIM_${teamName}_${price}_${claimId}_${userId}`;
    const buttons = ShopEmbeds.createPaymentMethodButtons(orderContext);
    
    await interaction.editReply({
      embeds: [embed],
      components: buttons
    });
  },

  // EMERGENCY FIX: Bulletproof team payment method selection handler
  async handleTeamPaymentMethodSelection(interaction) {
    console.log(`🏈 EMERGENCY: Team payment button clicked: ${interaction.customId}`);
    
    const customId = interaction.customId;
    const userId = interaction.user.id;
    
    try {
      // Handle cancel payment first (simplest case)
      if (customId.startsWith('cancel_payment_')) {
        await this.safeUpdateInteraction(interaction, {
          content: '❌ Team claim payment cancelled.',
          embeds: [],
          components: []
        });
        return;
      }
      
      // BULLETPROOF PARSING: Handle multiple customId formats
      const parts = customId.split('_');
      console.log(`🔍 Parsing customId parts:`, parts);
      
      let method, teamName, price, claimId, buttonUserId;
      
      // Strategy 1: Look for TEAM_CLAIM pattern
      if (parts.includes('TEAM') && parts.includes('CLAIM')) {
        const teamIndex = parts.indexOf('TEAM');
        const claimIndex = parts.indexOf('CLAIM');
        
        // Get method (first part or second part after manual)
        if (parts[0] === 'manual') {
          method = parts[1].toLowerCase();
        } else {
          method = parts[0].toLowerCase();
        }
        
        // Team name is after CLAIM
        teamName = parts[claimIndex + 1];
        price = parseFloat(parts[claimIndex + 2]);
        claimId = parts[claimIndex + 3];
        buttonUserId = parts[claimIndex + 4];
      } else {
        // Strategy 2: Fallback parsing
        method = parts[0] === 'manual' ? parts[1].toLowerCase() : parts[0].toLowerCase();
        teamName = parts[3] || parts[4] || 'Unknown';
        price = parseFloat(parts[4]) || parseFloat(parts[5]) || 0;
        claimId = null;
        buttonUserId = parts[parts.length - 1];
      }
      
      console.log(`🎯 Parsed: method=${method}, team=${teamName}, price=${price}, claimId=${claimId}, buttonUserId=${buttonUserId}`);
      
      // Security check - be flexible with userId matching
      if (buttonUserId && buttonUserId !== userId && buttonUserId !== 'none') {
        await this.safeEditReply(interaction, {
          content: '❌ You can only proceed with your own team claims.'
        });
        return;
      }
      
      // Validate required data
      if (!teamName || teamName === 'Unknown' || !price || price <= 0) {
        await this.safeEditReply(interaction, {
          content: '❌ Invalid team claim data. Please try the team claim process again.',
          embeds: [],
          components: []
        });
        return;
      }
      
      // Map payment method (with fallbacks)
      let unifiedMethod;
      switch(method.toLowerCase()) {
        case 'paypal': unifiedMethod = PAYMENT_METHOD.PAYPAL; break;
        case 'zelle': unifiedMethod = PAYMENT_METHOD.ZELLE; break;
        case 'cashapp': unifiedMethod = PAYMENT_METHOD.CASHAPP; break;
        case 'chime': unifiedMethod = PAYMENT_METHOD.CHIME; break;
        default: 
          console.warn(`Unknown payment method: ${method}, defaulting to Zelle`);
          unifiedMethod = PAYMENT_METHOD.ZELLE;
      }
      
      console.log(`💳 Creating order for ${teamName} - $${price} via ${unifiedMethod}`);
      
      // Create order with bulletproof error handling
      let order;
      try {
        order = await this.unifiedPaymentService.createOrder({
          type: ORDER_TYPE.TEAM_CLAIM,
          userId: userId,
          teamId: teamName,
          itemKey: `team_${teamName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          itemLabel: `${teamName} Team Claim`,
          playerName: null,
          quantity: 1,
          amount: price,
          method: unifiedMethod,
          guildId: interaction.guild.id,
          channelId: interaction.channel.id,
          metadata: {
            tier: teamService.getTeamTier(teamName) || 'Unknown',
            originalPrice: price,
            claimType: 'pending_claim',
            claimId: claimId,
            buttonCustomId: customId
          }
        });
        console.log(`✅ Order created: ${order.id}`);
      } catch (orderError) {
        console.error('Order creation failed:', orderError);
        await this.safeEditReply(interaction, {
          content: `❌ Failed to create payment order: ${orderError.message}. Please try again.`,
          embeds: [],
          components: []
        });
        return;
      }
      
      // Handle PayPal with bulletproof error handling
      if (unifiedMethod === PAYMENT_METHOD.PAYPAL) {
        try {
          const paypalService = require('../services/payments/paypal');
          const paypalOrder = await paypalService.createOrder({
            userId: userId,
            teamId: teamName,
            itemKey: order.itemKey,
            amount: price,
            description: `${teamName} Team Claim`
          });
          
          await this.unifiedPaymentService.updateOrderStatus(order.id, ORDER_STATUS.PENDING, {
            externalTransactionId: paypalOrder.orderId,
            metadata: {
              ...order.metadata,
              paypalOrderId: paypalOrder.orderId,
              paypalApproveUrl: paypalOrder.approveUrl
            }
          });
          
          await this.showTeamPaypalInstructions(interaction, order, paypalOrder);
        } catch (paypalError) {
          console.error('PayPal order creation failed:', paypalError);
          
          // Get team branding for fallback
          const teamColor = teamUtils.getTeamColor(teamName);
          const teamLogo = teamUtils.getTeamLogo(teamName);
          
          // For now, show manual PayPal instructions instead of failing
          const embed = new EmbedBuilder()
            .setTitle('💳 PayPal Payment Instructions')
            .setDescription('PayPal automation is temporarily unavailable. Please send manually:')
            .setColor(teamColor)
            .setThumbnail(teamLogo)
            .addFields(
              { name: '📧 Send Payment To:', value: '**adaviusg@gmail.com**', inline: false },
              { name: '💰 Amount:', value: `$${price.toFixed(2)}`, inline: true },
              { name: '📝 Note/Memo:', value: `${order.paymentCode}`, inline: true },
              { name: '🏈 Team:', value: teamName, inline: true },
              { name: '📱 After Sending:', value: [
                '1. Send payment via PayPal to **adaviusg@gmail.com**',
                `2. Include memo: **${order.paymentCode}**`,
                '3. Screenshot the completed payment',
                `4. Upload screenshot in <#${config.getChannel('RECEIPTS_CHANNEL_ID') || 'receipts channel'}>`,
                '5. Click "Upload Receipt" button below',
                '6. Staff will verify (5-30 minutes)'
              ].join('\n'), inline: false }
            )
            .setFooter({ text: 'Manual PayPal - Upload receipt when sent!' });

          // Add upload receipt button for manual PayPal
          const row = new ActionRowBuilder()
            .addComponents(
              new ButtonBuilder()
                .setCustomId(`upload_team_receipt_${order.id}`)
                .setLabel('📎 Upload Receipt')
                .setStyle(ButtonStyle.Primary),
              new ButtonBuilder()
                .setCustomId(`cancel_team_order_${order.id}`)
                .setLabel('❌ Cancel Order')
                .setStyle(ButtonStyle.Danger)
            );

          await this.safeEditReply(interaction, {
            embeds: [embed],
            components: [row]
          });
          return;
        }
      } else {
        // Manual payment instructions
        await this.showTeamPaymentInstructions(interaction, order);
      }
      
    } catch (error) {
      console.error('EMERGENCY: Team payment selection error:', error);
      await this.safeEditReply(interaction, {
        content: '❌ Payment system error. Please contact staff immediately for manual processing.',
        embeds: [],
        components: []
      });
    }
  },

  async showTeamPaypalInstructions(interaction, order, paypalOrder) {
    try {
      const embed = this.unifiedPaymentService.createOrderEmbed(order, true);
      
      embed.addFields({
        name: '💳 PayPal Payment Ready',
        value: [
          '1. Click **Pay with PayPal** button below',
          '2. Complete payment on PayPal\'s secure site',
          '3. Return here for automatic verification',
          '4. Team role will be assigned instantly upon confirmation'
        ].join('\n'),
        inline: false
      });

      embed.addFields({
        name: '🔗 Payment Link',
        value: `[Open PayPal Payment](${paypalOrder.approveUrl})`,
        inline: false
      });

      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setLabel('💳 Pay with PayPal')
            .setStyle(ButtonStyle.Link)
            .setURL(paypalOrder.approveUrl),
          new ButtonBuilder()
            .setCustomId(`cancel_team_order_${order.id}`)
            .setLabel('❌ Cancel')
            .setStyle(ButtonStyle.Danger)
        );

      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });

    } catch (error) {
      console.error('Error showing PayPal team payment instructions:', error);
      await interaction.editReply({
        content: '❌ An error occurred showing PayPal instructions. Please try again.',
        embeds: [],
        components: []
      });
    }
  },

  async showTeamPaymentInstructions(interaction, order) {
    try {
      const embed = this.unifiedPaymentService.createOrderEmbed(order, true);
      
      // Manual payment methods only
      const methodName = order.method.toUpperCase();
      const paymentDetails = this.getTeamPaymentDetails(order.method);
        
      embed.addFields({
        name: `📱 ${methodName} Payment Instructions`,
        value: [
          `1. Send $${order.amount.toFixed(2)} to: **${paymentDetails.recipient}**`,
          `2. Include memo/note: **${order.paymentCode}**`,
          '3. Take a screenshot of the completed payment',
          '4. Click "Upload Receipt" below',
          '5. Your team claim will be processed by staff (5-30 mins)'
        ].join('\n'),
        inline: false
      });

      embed.addFields({
        name: '⚡ Processing Info',
        value: `**Estimated time:** ${paymentDetails.processingTime}\n**Status updates:** Via DM`,
        inline: false
      });
      
      // Add order status buttons
      const row = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`check_team_order_status_${order.id}`)
            .setLabel('📋 Check Status')
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId(`cancel_team_order_${order.id}`)
            .setLabel('❌ Cancel Order')
            .setStyle(ButtonStyle.Danger)
        );
      
      if (order.method !== PAYMENT_METHOD.PAYPAL) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`upload_team_receipt_${order.id}`)
            .setLabel('📎 Upload Receipt')
            .setStyle(ButtonStyle.Primary)
        );
      }
      
      await interaction.editReply({
        embeds: [embed],
        components: [row]
      });
      
      // Log the team claim order creation for staff
      console.log(`🏈 Team claim order created: ${order.id} - ${order.itemLabel} ($${order.amount})`);
      
    } catch (error) {
      console.error('Error showing team payment instructions:', error);
      await interaction.editReply({
        content: '❌ An error occurred showing payment instructions. Please try again or contact staff.',
        embeds: [],
        components: []
      });
    }
  },

  getTeamPaymentDetails(method) {
    // Correct payment details as specified
    switch (method) {
      case PAYMENT_METHOD.ZELLE:
        return {
          recipient: '6072018966',
          processingTime: '5-30 minutes during business hours'
        };
      case PAYMENT_METHOD.CASHAPP:
        return {
          recipient: '$hollafam609',
          processingTime: '5-30 minutes during business hours'
        };
      case PAYMENT_METHOD.CHIME:
        return {
          recipient: '$griff843',
          processingTime: '5-30 minutes during business hours'
        };
      default:
        return {
          recipient: 'Contact Staff',
          processingTime: 'Manual processing required'
        };
    }
  },

  // Add the missing handleButton method that index.js expects
  async handleButton(interaction) {
    try {
      // Immediately defer the interaction to prevent "thinking" state
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 });
      }

      const customId = interaction.customId;
      
      // Route team payment method selection buttons
      if (customId.includes('TEAM_CLAIM')) {
        await this.handleTeamPaymentMethodSelection(interaction);
        return;
      }

      // Route team order management buttons
      if (customId.startsWith('check_team_order_status_') ||
          customId.startsWith('cancel_team_order_') ||
          customId.startsWith('upload_team_receipt_')) {
        await this.handleTeamOrderButtons(interaction);
        return;
      }

      // Handle other team-related buttons
      if (customId.startsWith('team_') || customId.startsWith('pending_')) {
        await interaction.editReply({
          content: '❌ This button action is not yet implemented. Please contact staff for assistance.',
        });
        return;
      }

      // Fallback for unrecognized team buttons
      await interaction.editReply({
        content: '❌ Unknown team button action. Please try again or contact staff.',
      });

    } catch (error) {
      console.error('Error in team handleButton:', error);
      
      try {
        const errorMessage = {
          content: '❌ An error occurred processing your team action. Please try again or contact staff.',
        };

        if (interaction.deferred) {
          await interaction.editReply(errorMessage);
        } else if (!interaction.replied) {
          await interaction.reply({ ...errorMessage, flags: 64 });
        }
      } catch (responseError) {
        console.error('Failed to send team button error response:', responseError);
      }
    }
  },

  // Handle team order management buttons (status, cancel, receipt upload)
  async handleTeamOrderButtons(interaction) {
    const customId = interaction.customId;
    const orderId = customId.split('_').pop();
    
    try {
      // Get order from unified payment service
      const order = await this.unifiedPaymentService.getOrder(orderId);
      
      if (!order) {
        await interaction.editReply({
          content: '❌ Order not found. It may have been cancelled or expired.',
        });
        return;
      }

      // Security check - user can only manage their own orders
      if (order.userId !== interaction.user.id) {
        await interaction.editReply({
          content: '❌ You can only manage your own orders.',
        });
        return;
      }

      if (customId.startsWith('check_team_order_status_')) {
        await this.showTeamOrderStatus(interaction, order);
      } else if (customId.startsWith('cancel_team_order_')) {
        await this.cancelTeamOrder(interaction, order);
      } else if (customId.startsWith('upload_team_receipt_')) {
        await this.showTeamReceiptUpload(interaction, order);
      }

    } catch (error) {
      console.error('Error handling team order button:', error);
      await interaction.editReply({
        content: '❌ An error occurred processing your order action. Please try again.',
      });
    }
  },

  async showTeamOrderStatus(interaction, order) {
    const embed = this.unifiedPaymentService.createOrderEmbed(order, true);
    embed.setTitle(`🏈 Team Claim Order Status - ${order.paymentCode}`);
    
    // Add team-specific status information
    if (order.status === ORDER_STATUS.PAID) {
      embed.addFields({
        name: '⚡ Next Steps',
        value: 'Your payment has been verified! Team role assignment is being processed.',
        inline: false
      });
    } else if (order.status === ORDER_STATUS.PENDING_PAYMENT) {
      embed.addFields({
        name: '💳 Payment Required',
        value: 'Please complete your payment using the instructions provided.',
        inline: false
      });
    }

    await interaction.editReply({
      embeds: [embed]
    });
  },

  async cancelTeamOrder(interaction, order) {
    if (order.status !== ORDER_STATUS.PENDING_PAYMENT && order.status !== ORDER_STATUS.PROCESSING) {
      await interaction.editReply({
        content: '❌ Cannot cancel this order. It may already be processed or paid.',
      });
      return;
    }

    try {
      await this.unifiedPaymentService.cancelOrder(order.id, interaction.user.id, 'User cancellation');
      
      await interaction.editReply({
        content: `✅ Team claim order ${order.paymentCode} has been cancelled. The team ${order.teamId} is now available for others to claim.`,
      });

      // Release the team back to available status
      await teamService.releaseTeam(order.teamId, interaction.user.id);

    } catch (error) {
      console.error('Error cancelling team order:', error);
      await interaction.editReply({
        content: '❌ Failed to cancel order. Please contact staff for assistance.',
      });
    }
  },

  async showTeamReceiptUpload(interaction, order) {
    // Allow manual PayPal uploads when automation fails
    if (order.method === PAYMENT_METHOD.PAYPAL && order.metadata?.paypalOrderId) {
      await this.safeEditReply(interaction, {
        content: '❌ PayPal orders are automatically verified. No receipt upload needed.',
      });
      return;
    }

    // Simple instructions for payment verification - no complex uploads needed
    const embed = new EmbedBuilder()
      .setTitle('📎 Payment Verification - Super Simple!')
      .setDescription(`**Upload screenshot in <#${config.getChannel('RECEIPTS_CHANNEL_ID')}>** for faster processing!`)
      .setColor(0x00ff00)
      .addFields(
        { name: '📱 Easy Steps:', value: [
          '1. **Screenshot** your completed payment',
          `2. **Upload in <#${config.getChannel('RECEIPTS_CHANNEL_ID')}>** (recommended)`,
          '3. **Include this code:** `' + order.paymentCode + '`',
          '4. **Wait 5-30 mins** for staff approval'
        ].join('\n'), inline: false },
        { name: '💰 Payment Details:', value: [
          `**Amount:** $${order.amount.toFixed(2)}`,
          `**Method:** ${order.method.toUpperCase()}`,
          `**Team:** ${order.teamId}`,
          `**Code:** \`${order.paymentCode}\``
        ].join('\n'), inline: false }
      )
      .setFooter({ text: 'No complex commands - just screenshot and reply!' });

    await this.safeEditReply(interaction, {
      embeds: [embed],
      components: [] // Remove buttons for simplicity
    });

    // Create approval request for commissioner
    try {
      const userName = interaction.user.displayName || interaction.user.username;
      const approval = await this.approvalService.createApprovalRequest({
        userId: interaction.user.id,
        userName: userName,
        paymentCode: order.paymentCode,
        amount: order.amount,
        method: order.method,
        itemType: 'team_claim',
        itemLabel: `${order.teamId} Team Claim`,
        teamId: order.teamId,
        channelId: interaction.channel.id,
        messageId: null // Will be set after commissioner notification is sent
      });

      // Send commissioner notification
      await this.sendCommissionerNotification(interaction.client, approval);
    } catch (notificationError) {
      console.warn('Failed to create commissioner notification:', notificationError.message);
    }
  },

  /**
   * Send commissioner notification for payment approval
   */
  async sendCommissionerNotification(client, approval) {
    try {
      // Get commissioner role or channel
      const commissionerRoleId = config.getCommissionerRoleId();
      const notificationChannelId = config.getChannel('PENDING_PAYMENTS_CHANNEL_ID') || 
                                     config.getChannel('PAYMENT_REVIEW_CHANNEL_ID') || 
                                     config.getChannel('NEW_ORDERS_CHANNEL_ID') ||
                                     config.getChannel('RECEIPTS_CHANNEL_ID'); // Fallback to receipts channel
      
      if (!notificationChannelId) {
        console.warn('No notification channel configured for commissioner alerts');
        return;
      }

      const channel = await client.channels.fetch(notificationChannelId);
      if (!channel) {
        console.warn('Could not find notification channel for commissioner alerts');
        return;
      }

      const embed = this.approvalService.createApprovalEmbed(approval);
      const buttons = this.approvalService.createApprovalButtons(approval.id);

      let content = `🚨 **Payment Verification Needed**`;
      if (commissionerRoleId) {
        content += ` <@&${commissionerRoleId}>`;
      }

      const message = await channel.send({
        content: content,
        embeds: [embed],
        components: [buttons]
      });

      console.log(`📨 Commissioner notification sent: ${approval.id}`);
      return message;

    } catch (error) {
      console.error('Error sending commissioner notification:', error);
    }
  },

  // EMERGENCY FIX: Safe interaction helpers to prevent timeouts
  async safeEditReply(interaction, options) {
    try {
      if (interaction.deferred) {
        await interaction.editReply(options);
      } else if (!interaction.replied) {
        await interaction.reply({ ...options, flags: 64 });
      }
    } catch (error) {
      if (error.code === 10062) {
        console.log('⚠️ Interaction expired during editReply - ignoring');
      } else {
        console.error('Error in safeEditReply:', error);
      }
    }
  },

  async safeUpdateInteraction(interaction, options) {
    try {
      if (interaction.deferred) {
        await interaction.editReply(options);
      } else if (!interaction.replied) {
        await interaction.update(options);
      }
    } catch (error) {
      if (error.code === 10062) {
        console.log('⚠️ Interaction expired during update - ignoring');
      } else {
        console.error('Error in safeUpdateInteraction:', error);
      }
    }
  },

  async safeReplyInteraction(interaction, options) {
    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply(options);
      } else if (interaction.deferred) {
        await interaction.editReply(options);
      }
    } catch (error) {
      if (error.code === 10062) {
        console.log('⚠️ Interaction expired during reply - ignoring');
      } else {
        console.error('Error in safeReplyInteraction:', error);
      }
    }
  }
};