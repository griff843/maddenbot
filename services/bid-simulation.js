/**
 * Bid Simulation System
 * 
 * Creates a comprehensive demonstration environment for the bidding system
 * that allows full testing and showcase of all bid processes, including DMs,
 * even when the bidding window is closed. This is purely for demonstration
 * and does not affect real data or payments.
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { loadData, saveData } = require('./storage');
const { teamUtils } = require('../data/teams');
const config = require('../config');
const { v4: uuidv4 } = require('uuid');

// Demo Mode States
const DEMO_MODE = {
  DISABLED: 'DISABLED',
  ENABLED: 'ENABLED',
  SHOWCASE: 'SHOWCASE'    // Special mode for league presentations
};

// Simulation Speed Settings
const SIMULATION_SPEED = {
  REAL_TIME: 1,
  FAST: 10,         // 10x speed - 4 hours = 24 minutes
  ULTRA_FAST: 60,   // 60x speed - 4 hours = 4 minutes
  INSTANT: 3600     // 3600x speed - 4 hours = 4 seconds
};

class BidSimulationService {
  constructor() {
    this.simulationState = loadData('bid-simulation') || {
      mode: DEMO_MODE.DISABLED,
      speed: SIMULATION_SPEED.FAST,
      activeSimulations: {},
      simulationHistory: [],
      demoParticipants: [],
      settings: {
        allowRealUsers: false,
        mockDMs: true,
        showAllNotifications: true,
        acceleratedTimers: true,
        demoChannel: null
      }
    };
    
    this.mockBots = new Map(); // Store mock bot participants
    this.simulationTimers = new Map();
    this.demoNotificationQueue = [];
    
    this.initializeMockBots();
  }

  /**
   * Initialize mock bot participants for demos
   */
  initializeMockBots() {
    const mockBots = [
      { id: 'demo_bot_1', username: 'BidMaster_2024', displayName: 'Bid Master' },
      { id: 'demo_bot_2', username: 'ChampionSeeker', displayName: 'Champion Seeker' },
      { id: 'demo_bot_3', username: 'TeamCollector', displayName: 'Team Collector' },
      { id: 'demo_bot_4', username: 'EliteOwner', displayName: 'Elite Owner' },
      { id: 'demo_bot_5', username: 'SportsFanatic', displayName: 'Sports Fanatic' },
      { id: 'demo_bot_6', username: 'MaddenPro', displayName: 'Madden Pro' }
    ];

    mockBots.forEach(bot => {
      this.mockBots.set(bot.id, bot);
    });
  }

  /**
   * Toggle demo mode on/off
   */
  toggleDemoMode(mode = null, adminId = null) {
    const previousMode = this.simulationState.mode;
    
    if (mode) {
      this.simulationState.mode = mode;
    } else {
      // Cycle through modes
      switch (this.simulationState.mode) {
        case DEMO_MODE.DISABLED:
          this.simulationState.mode = DEMO_MODE.ENABLED;
          break;
        case DEMO_MODE.ENABLED:
          this.simulationState.mode = DEMO_MODE.SHOWCASE;
          break;
        case DEMO_MODE.SHOWCASE:
          this.simulationState.mode = DEMO_MODE.DISABLED;
          break;
        default:
          this.simulationState.mode = DEMO_MODE.ENABLED;
      }
    }

    this.simulationState.lastToggled = Date.now();
    this.simulationState.toggledBy = adminId;
    this.saveSimulationState();

    console.log(`🎭 Demo mode changed: ${previousMode} → ${this.simulationState.mode} by ${adminId}`);

    return {
      success: true,
      previousMode,
      newMode: this.simulationState.mode,
      message: this.getDemoModeMessage()
    };
  }

  /**
   * Check if demo mode is enabled
   */
  isDemoModeActive() {
    return this.simulationState.mode !== DEMO_MODE.DISABLED;
  }

  /**
   * Check if showcase mode is active (special UI for league presentations)
   */
  isShowcaseMode() {
    return this.simulationState.mode === DEMO_MODE.SHOWCASE;
  }

  /**
   * Create a full bid war simulation
   */
  async createBidSimulation(teamName, initiatorId, guild, options = {}) {
    if (!this.isDemoModeActive()) {
      return { success: false, error: 'Demo mode is not enabled' };
    }

    const simulationId = `sim_${Date.now()}_${uuidv4().slice(0, 8)}`;
    
    const simulation = {
      id: simulationId,
      teamName: teamName,
      initiatorId: initiatorId,
      status: 'ACTIVE',
      startedAt: Date.now(),
      participants: this.selectDemoParticipants(options.participantCount || 4),
      currentBid: options.startingBid || teamUtils.getTeamPrice(teamName),
      currentBidder: null,
      bidHistory: [],
      phase: 'ACTIVE_BIDDING',
      round: 1,
      maxRounds: options.maxRounds || 3,
      speedMultiplier: options.speed || this.simulationState.speed,
      settings: {
        ...this.simulationState.settings,
        ...options
      },
      threadId: null,
      messageIds: [],
      notifications: {
        sent: [],
        queued: []
      }
    };

    // Add real user if allowed
    if (this.simulationState.settings.allowRealUsers && initiatorId) {
      simulation.participants.unshift({
        id: initiatorId,
        type: 'REAL_USER',
        username: 'real_user',
        displayName: 'Real User'
      });
    }

    // Create demo thread
    const threadResult = await this.createDemoThread(guild, simulation);
    if (!threadResult.success) {
      return threadResult;
    }

    simulation.threadId = threadResult.threadId;
    this.simulationState.activeSimulations[simulationId] = simulation;
    this.saveSimulationState();

    // Start the simulation flow
    await this.startSimulationFlow(simulationId, guild);

    return {
      success: true,
      simulationId: simulationId,
      threadId: simulation.threadId,
      participants: simulation.participants.length,
      teamName: teamName
    };
  }

  /**
   * Create demo thread for simulation
   */
  async createDemoThread(guild, simulation) {
    try {
      const channelId = config.getChannel('BID_WARS_CHANNEL_ID');
      const channel = guild.channels.cache.get(channelId);
      
      if (!channel) {
        return { success: false, error: 'Demo channel not found' };
      }

      const threadName = `🎭 DEMO: ${simulation.teamName} Bid Simulation`;
      const thread = await channel.threads.create({
        name: threadName,
        autoArchiveDuration: 1440,
        reason: `Bid simulation for ${simulation.teamName}`
      });

      // Send initial demo message
      const demoEmbed = new EmbedBuilder()
        .setTitle('🎭 BID SIMULATION ACTIVE')
        .setDescription(
          `**This is a demonstration of the bidding system**\n\n` +
          `**Team:** ${simulation.teamName}\n` +
          `**Simulation Speed:** ${simulation.speedMultiplier}x\n` +
          `**Participants:** ${simulation.participants.length}\n` +
          `**Mode:** ${this.simulationState.mode}`
        )
        .setColor(0xFF6B00)
        .addFields(
          { name: 'Features Being Demonstrated', value: 
            '• Bid placement and validation\n' +
            '• DM notifications to participants\n' +
            '• Anti-sniping extensions\n' +
            '• Round progression\n' +
            '• Win/lose notifications', inline: false
          },
          { name: 'Note', value: 'This is for demonstration only. No real money or teams are involved.', inline: false }
        )
        .setFooter({ text: 'Simulation will begin shortly...' })
        .setTimestamp();

      await thread.send({ embeds: [demoEmbed] });

      return {
        success: true,
        threadId: thread.id,
        thread: thread
      };
    } catch (error) {
      console.error('Error creating demo thread:', error);
      return { success: false, error: 'Failed to create demo thread' };
    }
  }

  /**
   * Start the simulation flow
   */
  async startSimulationFlow(simulationId, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    if (!simulation) return;

    // Initial delay
    await this.delay(2000);

    // Start with first participant
    const firstParticipant = simulation.participants[0];
    await this.simulateBid(simulationId, firstParticipant, simulation.currentBid + 10, guild);

    // Schedule remaining bids
    this.scheduleSimulatedBids(simulationId, guild);
  }

  /**
   * Simulate a bid from a participant
   */
  async simulateBid(simulationId, participant, amount, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    if (!simulation || simulation.status !== 'ACTIVE') return;

    const thread = guild.channels.cache.get(simulation.threadId);
    if (!thread) return;

    // Update simulation state
    simulation.currentBid = amount;
    simulation.currentBidder = participant.id;
    simulation.bidHistory.push({
      participant: participant,
      amount: amount,
      timestamp: Date.now(),
      round: simulation.round
    });

    // Create bid embed
    const bidEmbed = new EmbedBuilder()
      .setTitle('💰 New Bid Placed!')
      .setDescription(`**${participant.displayName}** placed a bid`)
      .setColor(teamUtils.getTeamColor(simulation.teamName))
      .addFields(
        { name: 'Bid Amount', value: `$${amount}`, inline: true },
        { name: 'Bidder', value: participant.displayName, inline: true },
        { name: 'Round', value: `${simulation.round}/${simulation.maxRounds}`, inline: true }
      )
      .setTimestamp();

    await thread.send({ embeds: [bidEmbed] });

    // Send mock DM notifications
    await this.sendMockDMNotifications(simulationId, participant, amount, guild);

    // Check for anti-sniping (demo version)
    if (Math.random() < 0.3) { // 30% chance of extension
      await this.simulateAntiSnipeExtension(simulationId, guild);
    }

    this.saveSimulationState();
    
    console.log(`🎭 Simulated bid: ${participant.displayName} bid $${amount} in simulation ${simulationId}`);
  }

  /**
   * Send mock DM notifications to demonstrate the system
   */
  async sendMockDMNotifications(simulationId, bidder, amount, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    const thread = guild.channels.cache.get(simulation.threadId);

    if (!simulation.settings.mockDMs) return;

    // Create mock DM notification display
    const otherParticipants = simulation.participants.filter(p => p.id !== bidder.id);
    
    for (const participant of otherParticipants.slice(0, 3)) { // Show max 3 for readability
      const dmEmbed = new EmbedBuilder()
        .setTitle('📧 Mock DM Notification')
        .setDescription(`**Simulated DM sent to ${participant.displayName}**`)
        .setColor(0x7289DA)
        .addFields(
          { name: 'Message Content', value: 
            `🔥 **You've been outbid on ${simulation.teamName}!**\n` +
            `New bid: $${amount} by ${bidder.displayName}\n` +
            `Previous bid: $${amount - 10}\n` +
            `Minimum next bid: $${amount + 5}`, inline: false
          }
        )
        .setFooter({ text: 'This demonstrates the DM notification system' })
        .setTimestamp();

      await thread.send({ embeds: [dmEmbed] });
      await this.delay(500); // Small delay between notifications
    }

    // Add notification to history
    simulation.notifications.sent.push({
      type: 'OUTBID_NOTIFICATION',
      bidder: bidder.id,
      amount: amount,
      recipients: otherParticipants.map(p => p.id),
      timestamp: Date.now()
    });
  }

  /**
   * Simulate anti-snipe extension
   */
  async simulateAntiSnipeExtension(simulationId, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    const thread = guild.channels.cache.get(simulation.threadId);

    const extensionEmbed = new EmbedBuilder()
      .setTitle('⏰ Anti-Snipe Extension Triggered!')
      .setDescription('Bidding window extended due to late bid')
      .setColor(0xFF8800)
      .addFields(
        { name: 'Extension', value: '5 minutes', inline: true },
        { name: 'Reason', value: 'Late bid protection', inline: true },
        { name: 'Remaining Extensions', value: '2/3', inline: true }
      )
      .setFooter({ text: 'This prevents last-second sniping' })
      .setTimestamp();

    await thread.send({ embeds: [extensionEmbed] });
  }

  /**
   * Schedule simulated bids throughout the demo
   */
  scheduleSimulatedBids(simulationId, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    const baseDelay = 5000 / simulation.speedMultiplier; // 5 seconds at normal speed

    let delay = baseDelay;
    let currentBid = simulation.currentBid;

    // Schedule 5-8 more bids
    const totalBids = 5 + Math.floor(Math.random() * 4);
    
    for (let i = 1; i < totalBids; i++) {
      delay += (3000 + Math.random() * 7000) / simulation.speedMultiplier;
      
      const timer = setTimeout(async () => {
        const participant = simulation.participants[i % simulation.participants.length];
        currentBid += 5 + Math.floor(Math.random() * 20); // Increment by $5-25
        
        await this.simulateBid(simulationId, participant, currentBid, guild);
        
        // Check if this should be the final bid
        if (i >= totalBids - 1) {
          setTimeout(async () => {
            await this.completeSimulation(simulationId, guild);
          }, 3000 / simulation.speedMultiplier);
        }
      }, delay);

      this.simulationTimers.set(`${simulationId}_bid_${i}`, timer);
    }
  }

  /**
   * Complete the simulation with winner announcement
   */
  async completeSimulation(simulationId, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    if (!simulation) return;

    const thread = guild.channels.cache.get(simulation.threadId);
    if (!thread) return;

    simulation.status = 'COMPLETED';
    simulation.completedAt = Date.now();
    
    const winner = simulation.participants.find(p => p.id === simulation.currentBidder);
    
    const winnerEmbed = new EmbedBuilder()
      .setTitle('🏆 Simulation Complete!')
      .setDescription(`**${winner.displayName}** wins ${simulation.teamName}!`)
      .setColor(0x00FF00)
      .addFields(
        { name: 'Winning Bid', value: `$${simulation.currentBid}`, inline: true },
        { name: 'Total Bids', value: `${simulation.bidHistory.length}`, inline: true },
        { name: 'Participants', value: `${simulation.participants.length}`, inline: true },
        { name: 'Duration', value: this.formatDuration(simulation.startedAt, Date.now()), inline: true },
        { name: 'Speed', value: `${simulation.speedMultiplier}x`, inline: true },
        { name: 'Final Status', value: 'Payment Processing', inline: true }
      )
      .setFooter({ text: 'This concludes the bidding simulation' })
      .setTimestamp();

    await thread.send({ embeds: [winnerEmbed] });

    // Send mock winner DM
    await this.sendMockWinnerNotification(simulationId, winner, guild);

    // Add to history
    this.simulationState.simulationHistory.push({
      ...simulation,
      duration: Date.now() - simulation.startedAt
    });

    // Clean up
    delete this.simulationState.activeSimulations[simulationId];
    this.cleanupSimulationTimers(simulationId);
    this.saveSimulationState();

    console.log(`🎭 Simulation completed: ${simulationId} - ${winner.displayName} wins ${simulation.teamName}`);
  }

  /**
   * Send mock winner notification
   */
  async sendMockWinnerNotification(simulationId, winner, guild) {
    const simulation = this.simulationState.activeSimulations[simulationId];
    const thread = guild.channels.cache.get(simulation.threadId);

    const winnerDMEmbed = new EmbedBuilder()
      .setTitle('🎉 Mock Winner DM')
      .setDescription(`**Simulated DM sent to ${winner.displayName}**`)
      .setColor(0x00FF00)
      .addFields(
        { name: 'Message Content', value:
          `🏆 **Congratulations! You won ${simulation.teamName}!**\n\n` +
          `**Winning Bid:** $${simulation.currentBid}\n` +
          `**Payment Deadline:** 24 hours\n` +
          `**Instructions:** Use /pay ${simulation.teamName} to complete your purchase\n\n` +
          `Thank you for participating in our bidding system!`, inline: false
        }
      )
      .setFooter({ text: 'Winner would receive actual payment instructions in live system' })
      .setTimestamp();

    await thread.send({ embeds: [winnerDMEmbed] });
  }

  /**
   * Select demo participants for simulation
   */
  selectDemoParticipants(count = 4) {
    const availableBots = Array.from(this.mockBots.values());
    const shuffled = availableBots.sort(() => Math.random() - 0.5);
    
    return shuffled.slice(0, Math.min(count, availableBots.size)).map(bot => ({
      ...bot,
      type: 'MOCK_BOT'
    }));
  }

  /**
   * Create preset scenarios for quick demos
   */
  getPresetScenarios() {
    return {
      'quick_demo': {
        name: 'Quick Demo',
        description: 'Fast-paced demo (2 minutes)',
        settings: {
          participantCount: 3,
          maxRounds: 2,
          speed: SIMULATION_SPEED.ULTRA_FAST,
          startingBid: 50
        }
      },
      'full_showcase': {
        name: 'Full Showcase',
        description: 'Complete bidding experience (5 minutes)',
        settings: {
          participantCount: 6,
          maxRounds: 4,
          speed: SIMULATION_SPEED.FAST,
          startingBid: 75
        }
      },
      'tier1_premium': {
        name: 'Tier 1 Premium Demo',
        description: 'High-stakes bidding simulation',
        settings: {
          participantCount: 5,
          maxRounds: 3,
          speed: SIMULATION_SPEED.FAST,
          startingBid: 200
        }
      },
      'lightning_round': {
        name: 'Lightning Round',
        description: 'Ultra-fast demonstration (30 seconds)',
        settings: {
          participantCount: 4,
          maxRounds: 2,
          speed: SIMULATION_SPEED.INSTANT,
          startingBid: 25
        }
      }
    };
  }

  /**
   * Run a preset scenario
   */
  async runPresetScenario(scenarioName, teamName, initiatorId, guild) {
    const scenarios = this.getPresetScenarios();
    const scenario = scenarios[scenarioName];
    
    if (!scenario) {
      return { success: false, error: 'Unknown scenario' };
    }

    return await this.createBidSimulation(teamName, initiatorId, guild, scenario.settings);
  }

  /**
   * Stop all active simulations
   */
  stopAllSimulations() {
    const activeCount = Object.keys(this.simulationState.activeSimulations).length;
    
    // Clear all simulation timers
    for (const [timerId, timer] of this.simulationTimers.entries()) {
      clearTimeout(timer);
    }
    this.simulationTimers.clear();

    // Mark all as stopped
    Object.values(this.simulationState.activeSimulations).forEach(sim => {
      sim.status = 'STOPPED';
      sim.stoppedAt = Date.now();
    });

    this.simulationState.activeSimulations = {};
    this.saveSimulationState();

    console.log(`🛑 Stopped ${activeCount} active simulations`);

    return {
      success: true,
      stoppedCount: activeCount
    };
  }

  /**
   * Get simulation status and statistics
   */
  getSimulationStatus() {
    const active = Object.keys(this.simulationState.activeSimulations).length;
    const total = this.simulationState.simulationHistory.length + active;
    
    const stats = {
      demoMode: this.simulationState.mode,
      active: active,
      completed: this.simulationState.simulationHistory.length,
      total: total,
      settings: this.simulationState.settings,
      uptime: this.simulationState.lastToggled ? Date.now() - this.simulationState.lastToggled : 0
    };

    // Calculate success metrics
    if (this.simulationState.simulationHistory.length > 0) {
      const avgDuration = this.simulationState.simulationHistory
        .reduce((sum, sim) => sum + sim.duration, 0) / this.simulationState.simulationHistory.length;
      
      stats.avgDuration = avgDuration;
      stats.avgParticipants = this.simulationState.simulationHistory
        .reduce((sum, sim) => sum + sim.participants.length, 0) / this.simulationState.simulationHistory.length;
    }

    return stats;
  }

  /**
   * Clean up simulation timers
   */
  cleanupSimulationTimers(simulationId) {
    for (const [timerId, timer] of this.simulationTimers.entries()) {
      if (timerId.startsWith(simulationId)) {
        clearTimeout(timer);
        this.simulationTimers.delete(timerId);
      }
    }
  }

  /**
   * Helper methods
   */
  getDemoModeMessage() {
    switch (this.simulationState.mode) {
      case DEMO_MODE.DISABLED:
        return '🎭 Demo mode is **DISABLED** - Normal bidding rules apply';
      case DEMO_MODE.ENABLED:
        return '🎭 Demo mode is **ENABLED** - Simulations can be run alongside normal operations';
      case DEMO_MODE.SHOWCASE:
        return '🎭 **SHOWCASE MODE** active - Premium demonstration mode for league presentations';
      default:
        return 'Unknown demo mode state';
    }
  }

  formatDuration(start, end) {
    const duration = end - start;
    const minutes = Math.floor(duration / 60000);
    const seconds = Math.floor((duration % 60000) / 1000);
    
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    } else {
      return `${seconds}s`;
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  saveSimulationState() {
    saveData('bid-simulation', this.simulationState);
  }

  /**
   * Update simulation settings
   */
  updateSettings(newSettings, adminId) {
    this.simulationState.settings = {
      ...this.simulationState.settings,
      ...newSettings
    };
    
    this.simulationState.settingsUpdatedBy = adminId;
    this.simulationState.settingsUpdatedAt = Date.now();
    this.saveSimulationState();

    console.log(`⚙️ Simulation settings updated by ${adminId}:`, newSettings);

    return {
      success: true,
      settings: this.simulationState.settings
    };
  }

  /**
   * Force bypass bidding window restrictions (demo mode only)
   */
  shouldBypassWindowRestrictions() {
    return this.isDemoModeActive();
  }

  /**
   * Check if user/action is part of simulation
   */
  isSimulatedAction(userId, threadId) {
    if (!this.isDemoModeActive()) return false;
    
    // Check if this is a simulation thread
    const simulation = Object.values(this.simulationState.activeSimulations)
      .find(sim => sim.threadId === threadId);
    
    return !!simulation;
  }
}

module.exports = new BidSimulationService();