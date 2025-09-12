const { EmbedBuilder } = require('discord.js');
const fs = require('fs').promises;
const path = require('path');

class SchedulingEnforcementService {
    constructor() {
        this.auditLogPath = path.join(__dirname, '../../storage/scheduling-audit.json');
        this.ensureAuditLog();
    }

    async ensureAuditLog() {
        try {
            await fs.access(this.auditLogPath);
        } catch {
            await fs.writeFile(this.auditLogPath, JSON.stringify([]), 'utf8');
        }
    }

    async logAuditEntry(threadId, userId, action, details) {
        try {
            const auditLog = JSON.parse(await fs.readFile(this.auditLogPath, 'utf8'));
            const entry = {
                timestamp: new Date().toISOString(),
                threadId,
                userId,
                action,
                details
            };
            auditLog.push(entry);
            await fs.writeFile(this.auditLogPath, JSON.stringify(auditLog, null, 2), 'utf8');
        } catch (error) {
            console.error('Failed to write audit log:', error);
        }
    }

    async validateGameThread(channel) {
        // Check if this is a thread and was created by Neon (bot)
        if (!channel.isThread()) {
            return {
                valid: false,
                reason: 'This command can only be used inside game threads.'
            };
        }

        // Check if thread was created by the bot (Neon)
        const thread = channel;
        if (!thread.ownerId || thread.ownerId === thread.guild.members.me?.id) {
            return { valid: true };
        }

        // Additional check: look for bot-created thread patterns
        const threadName = thread.name.toLowerCase();
        const botCreatedPatterns = ['game thread', 'vs', 'week'];
        const isBotThread = botCreatedPatterns.some(pattern => 
            threadName.includes(pattern)
        );

        if (!isBotThread) {
            return {
                valid: false,
                reason: 'This command can only be used in Neon-created game threads.'
            };
        }

        return { valid: true };
    }

    async getSimWindow(threadId, threadCreatedTimestamp) {
        // Check for commissioner override first
        const windowTracking = require('./window-tracking');
        const override = await windowTracking.getWindowOverride(threadId);
        if (override) {
            return {
                start: new Date(override.start),
                end: new Date(override.end),
                isOverride: true
            };
        }

        // Default: thread creation timestamp + 48 hours
        const start = new Date(threadCreatedTimestamp);
        const end = new Date(start.getTime() + (48 * 60 * 60 * 1000)); // 48 hours

        return {
            start,
            end,
            isOverride: false
        };
    }

    /**
     * Verify 24-hour contact rule compliance by analyzing thread messages
     * @param {string} userId - User ID to check
     * @param {string} threadId - Thread ID to analyze
     * @param {string} week - Optional week identifier
     * @returns {Object} Contact compliance result
     */
    async verifyContactCompliance(userId, threadId, week = null) {
        try {
            const client = require('../../index'); // Get the Discord client instance
            
            const thread = await client.channels.fetch(threadId);
            if (!thread || !thread.isThread()) {
                return {
                    compliant: false,
                    error: 'Invalid thread ID or thread not found',
                    lastContact: null,
                    timeRemaining: 0,
                    simWindow: null
                };
            }

            // Get thread creation time
            const threadCreatedAt = thread.createdTimestamp;
            const deadline24Hr = threadCreatedAt + (24 * 60 * 60 * 1000); // 24 hours after thread creation
            
            // Get sim window (48 hours after creation by default, or from overrides)
            const simWindow = await this.getSimWindow(threadId, threadCreatedAt);
            
            // Analyze thread messages to find user's first contact within 24 hours
            const messages = await thread.messages.fetch({ limit: 100 });
            let firstContact = null;
            let lastContact = null;

            for (const [messageId, message] of messages) {
                if (message.author.id === userId && !message.author.bot) {
                    const messageTime = message.createdTimestamp;
                    
                    // Track all contact for general reference
                    if (!lastContact || messageTime > lastContact.timestamp) {
                        lastContact = {
                            timestamp: messageTime,
                            messageId: messageId,
                            messageUrl: message.url,
                            content: message.content.substring(0, 100) // First 100 chars for reference
                        };
                    }

                    // Check if this message was within 24 hours of thread creation
                    if (messageTime <= deadline24Hr && (!firstContact || messageTime < firstContact.timestamp)) {
                        firstContact = {
                            timestamp: messageTime,
                            messageId: messageId,
                            messageUrl: message.url,
                            content: message.content.substring(0, 100)
                        };
                    }
                }
            }

            const now = Date.now();
            const timeRemaining = Math.max(0, deadline24Hr - now);
            const compliant = firstContact !== null; // User made contact within 24 hours

            return {
                compliant,
                lastContact: lastContact || firstContact,
                firstContact,
                timeRemaining,
                simWindow: {
                    startTime: simWindow.start.getTime(),
                    endTime: simWindow.end.getTime()
                },
                threadCreatedAt,
                deadline24Hr,
                week,
                analysis: {
                    totalMessages: messages.filter(m => m.author.id === userId).size,
                    contactWithin24Hr: compliant,
                    threadAge: now - threadCreatedAt
                }
            };

        } catch (error) {
            console.error('Error verifying contact compliance:', error);
            return {
                compliant: false,
                error: error.message,
                lastContact: null,
                timeRemaining: 0,
                simWindow: null
            };
        }
    }

    /**
     * Get thread status and basic information
     * @param {string} threadId - Thread ID to analyze
     * @returns {Object} Thread status information
     */
    async getThreadStatus(threadId) {
        try {
            const client = require('../../index');
            const thread = await client.channels.fetch(threadId);
            
            if (!thread || !thread.isThread()) {
                return {
                    isGameThread: false,
                    createdAt: 0,
                    participants: [],
                    error: 'Invalid thread or thread not found'
                };
            }

            // Check if this looks like a game thread
            const threadName = thread.name.toLowerCase();
            const isGameThread = threadName.includes('vs') || 
                              threadName.includes('game') || 
                              threadName.includes('neon') ||
                              threadName.includes('@'); // Teams mentioned with @

            // Extract participants from thread name or initial messages
            const participants = await this.extractParticipants(thread);

            return {
                isGameThread,
                createdAt: thread.createdTimestamp,
                threadName: thread.name,
                participants,
                ownerId: thread.ownerId,
                memberCount: thread.memberCount || 0
            };

        } catch (error) {
            console.error('Error getting thread status:', error);
            return {
                isGameThread: false,
                createdAt: 0,
                participants: [],
                error: error.message
            };
        }
    }

    /**
     * Extract participant user IDs from thread
     * @param {Object} thread - Discord thread object
     * @returns {Array} Array of user IDs
     */
    async extractParticipants(thread) {
        try {
            const participants = new Set();
            
            // Add thread owner if present
            if (thread.ownerId) {
                participants.add(thread.ownerId);
            }

            // Get thread members
            const members = await thread.members.fetch();
            members.forEach(member => {
                if (!member.user.bot) {
                    participants.add(member.user.id);
                }
            });

            // Try to extract from initial messages mentioning users
            const messages = await thread.messages.fetch({ limit: 10 });
            for (const [messageId, message] of messages) {
                if (message.mentions.users.size > 0) {
                    message.mentions.users.forEach(user => {
                        if (!user.bot) {
                            participants.add(user.id);
                        }
                    });
                }
            }

            return Array.from(participants);

        } catch (error) {
            console.error('Error extracting participants:', error);
            return [];
        }
    }

    /**
     * Log contact check for audit purposes
     * @param {Object} checkData - Contact check data to log
     */
    async logContactCheck(checkData) {
        try {
            const auditLog = JSON.parse(await fs.readFile(this.auditLogPath, 'utf8'));
            
            const logEntry = {
                id: `contact-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                type: 'CONTACT_CHECK',
                timestamp: checkData.timestamp,
                data: {
                    userId: checkData.userId,
                    checkedBy: checkData.checkedBy,
                    threadId: checkData.threadId,
                    threadName: checkData.threadName,
                    week: checkData.week,
                    result: {
                        compliant: checkData.result.compliant,
                        hasLastContact: !!checkData.result.lastContact,
                        timeRemaining: checkData.result.timeRemaining,
                        simWindow: checkData.result.simWindow
                    }
                }
            };

            auditLog.push(logEntry);
            
            // Keep only last 1000 entries
            if (auditLog.length > 1000) {
                auditLog.splice(0, auditLog.length - 1000);
            }

            await fs.writeFile(this.auditLogPath, JSON.stringify(auditLog, null, 2), 'utf8');
            return logEntry.id;

        } catch (error) {
            console.error('Error logging contact check:', error);
            return null;
        }
    }

    /**
     * Log sim window override for audit purposes
     * @param {Object} overrideData - Window override data to log
     */
    async logWindowOverride(overrideData) {
        try {
            const auditLog = JSON.parse(await fs.readFile(this.auditLogPath, 'utf8'));
            
            const logEntry = {
                id: `window-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                type: 'WINDOW_OVERRIDE',
                timestamp: overrideData.timestamp,
                data: {
                    windowType: overrideData.windowType,
                    week: overrideData.week,
                    startTime: overrideData.startTime,
                    endTime: overrideData.endTime,
                    setBy: overrideData.setBy,
                    guildId: overrideData.guildId,
                    channelId: overrideData.channelId,
                    duration: overrideData.endTime - overrideData.startTime
                }
            };

            auditLog.push(logEntry);
            
            // Keep only last 1000 entries
            if (auditLog.length > 1000) {
                auditLog.splice(0, auditLog.length - 1000);
            }

            await fs.writeFile(this.auditLogPath, JSON.stringify(auditLog, null, 2), 'utf8');
            return logEntry.id;

        } catch (error) {
            console.error('Error logging window override:', error);
            return null;
        }
    }

    /**
     * Analyze thread messages for 24-hour rule compliance
     * @param {Object} thread - Discord thread object
     * @param {Object} simWindow - Simulation window with start and end dates
     * @returns {Object} Analysis results
     */
    async analyzeThreadMessages(thread, simWindow) {
        const messages = [];
        let lastMessageId;

        // Fetch all messages from the thread
        try {
            while (true) {
                const fetchOptions = { limit: 100 };
                if (lastMessageId) {
                    fetchOptions.before = lastMessageId;
                }

                const batch = await thread.messages.fetch(fetchOptions);
                if (batch.size === 0) break;

                // Convert collection to array safely
                const batchArray = [];
                if (batch.values && typeof batch.values === 'function') {
                    for (const message of batch.values()) {
                        batchArray.push(message);
                    }
                } else {
                    // Fallback for mock objects
                    batch.forEach && batch.forEach(msg => batchArray.push(msg));
                }

                if (batchArray.length === 0) break;

                // Add to messages array
                messages.push(...batchArray);
                lastMessageId = batchArray[batchArray.length - 1]?.id;
            }
        } catch (error) {
            console.error('Error fetching thread messages:', error);
            // Continue with whatever messages we have
        }

        // Sort messages by timestamp (oldest first)
        messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);

        // Find unique users who posted in first 24 hours
        const first24Hours = simWindow.start.getTime() + (24 * 60 * 60 * 1000);
        const usersInFirst24h = new Set();
        const userMessages = new Map();

        for (const message of messages) {
            const messageTime = message.createdTimestamp;
            
            // Only count messages within the sim window
            if (messageTime < simWindow.start.getTime() || messageTime > simWindow.end.getTime()) {
                continue;
            }

            // Skip bot messages
            if (message.author.bot) continue;

            const userId = message.author.id;
            
            // Track all user messages for analysis
            if (!userMessages.has(userId)) {
                userMessages.set(userId, []);
            }
            userMessages.get(userId).push({
                timestamp: messageTime,
                content: message.content,
                inFirst24h: messageTime <= first24Hours
            });

            // Check if message was in first 24 hours
            if (messageTime <= first24Hours) {
                usersInFirst24h.add(userId);
            }
        }

        return {
            usersInFirst24h: Array.from(usersInFirst24h),
            allUserMessages: userMessages,
            simWindow,
            totalMessages: messages.length
        };
    }

    /**
     * Process a 24-hour rule claim
     * @param {Object} interaction - Discord interaction object
     * @returns {Object} Claim processing result
     */
    async process24HourClaim(interaction) {
        try {
            const thread = interaction.channel;
            
            // Validate this is a game thread
            const threadValidation = await this.validateGameThread(thread);
            if (!threadValidation.valid) {
                return {
                    success: false,
                    message: threadValidation.reason
                };
            }

            // Get sim window (default or override)
            const simWindow = await this.getSimWindow(thread.id, thread.createdTimestamp);
            
            // Check timing - must claim minimum 4 hours before 24-hour mark
            const now = Date.now();
            const twentyHourMark = simWindow.start.getTime() + (20 * 60 * 60 * 1000); // 20 hours = 4 hours before 24h mark
            
            if (now > twentyHourMark) {
                return {
                    success: false,
                    message: 'You can only claim the 24-hour rule within the first 20 hours of the sim window (minimum 4 hours before the 24-hour mark).'
                };
            }

            // Analyze thread messages
            const analysis = await this.analyzeThreadMessages(thread, simWindow);
            
            // Find all participants (users who posted any message in the thread)
            const allParticipants = Array.from(analysis.allUserMessages.keys());
            
            if (allParticipants.length < 2) {
                return {
                    success: false,
                    message: 'Not enough participants found in this thread to evaluate the 24-hour rule.'
                };
            }

            // Determine who met and didn't meet the requirement
            const metRequirement = [];
            const didNotMeet = [];

            for (const userId of allParticipants) {
                if (analysis.usersInFirst24h.includes(userId)) {
                    metRequirement.push(userId);
                } else {
                    didNotMeet.push(userId);
                }
            }

            // Log audit entry
            await this.logAuditEntry(thread.id, interaction.user.id, '24hr-claim', {
                simWindow: {
                    start: simWindow.start.toISOString(),
                    end: simWindow.end.toISOString(),
                    isOverride: simWindow.isOverride
                },
                participants: allParticipants.length,
                metRequirement: metRequirement.length,
                didNotMeet: didNotMeet.length,
                claimTime: new Date().toISOString()
            });

            return {
                success: true,
                data: {
                    simWindow,
                    metRequirement,
                    didNotMeet,
                    totalParticipants: allParticipants.length,
                    analysis
                }
            };

        } catch (error) {
            console.error('Error processing 24-hour claim:', error);
            return {
                success: false,
                message: 'An error occurred while processing the 24-hour claim. Please try again.'
            };
        }
    }

    /**
     * Create result embed for claim process
     * @param {Object} result - Claim processing result
     * @returns {Object} Discord embed
     */
    createClaimResultEmbed(result) {
        const { EmbedBuilder } = require('discord.js');
        
        const embed = new EmbedBuilder()
            .setColor('#00ff00')
            .setTitle('📅 24-Hour Contact Rule - Claim Result')
            .setTimestamp();

        const { simWindow, metRequirement, didNotMeet, totalParticipants } = result.data;
        
        // Sim window info
        const windowStart = simWindow.start.toLocaleString();
        const windowEnd = simWindow.end.toLocaleString();
        const windowType = simWindow.isOverride ? '(Commissioner Override)' : '(Default)';
        
        embed.addFields([
            {
                name: '🕐 Sim Window',
                value: `**Start:** ${windowStart}\n**End:** ${windowEnd}\n${windowType}`,
                inline: false
            },
            {
                name: '✅ Met 24-Hour Requirement',
                value: metRequirement.length > 0 
                    ? metRequirement.map(userId => `<@${userId}>`).join('\n')
                    : 'None',
                inline: true
            },
            {
                name: '❌ Did NOT Meet Requirement',
                value: didNotMeet.length > 0 
                    ? didNotMeet.map(userId => `<@${userId}>`).join('\n')
                    : 'None',
                inline: true
            }
        ]);

        embed.setFooter({
            text: `Total Participants: ${totalParticipants} | Only messages in THIS thread count as proof`
        });

        // Set color based on result
        if (didNotMeet.length > 0) {
            embed.setColor('#ff6b6b'); // Red if someone didn't meet requirement
        } else {
            embed.setColor('#51cf66'); // Green if everyone met requirement
        }

        return embed;
    }
}

module.exports = { SchedulingEnforcementService };