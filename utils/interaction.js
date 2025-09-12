/**
 * Interaction utilities for handling Discord.js interactions safely
 * Prevents "Unknown interaction" and "Interaction already acknowledged" errors
 */

/**
 * Safely defer an interaction reply with proper error handling
 * @param {Interaction} interaction - Discord interaction
 * @param {Object} options - Defer options
 * @returns {Promise<boolean>} Success status
 */
async function safeDeferReply(interaction, options = {}) {
  try {
    if (interaction.replied || interaction.deferred) {
      console.warn(`Interaction ${interaction.id} already handled`);
      return true;
    }
    
    // Check if interaction is still valid (within 3 second window)
    const interactionAge = Date.now() - interaction.createdTimestamp;
    if (interactionAge > 2500) { // 2.5 seconds to be safe
      console.warn(`Interaction ${interaction.id} is too old to defer (${interactionAge}ms)`);
      return false;
    }
    
    // Use flags instead of ephemeral for better compatibility
    const deferOptions = {
      flags: options.ephemeral ? 64 : undefined, // 64 = EPHEMERAL flag
      ...options
    };
    
    await interaction.deferReply(deferOptions);
    console.log(`Successfully deferred interaction ${interaction.id}`);
    return true;
  } catch (error) {
    // Check for specific error codes
    if (error.code === 10062) { // Unknown interaction
      console.warn(`Interaction ${interaction.id} expired or unknown`);
      return false;
    }
    if (error.code === 40060) { // Already acknowledged
      console.warn(`Interaction ${interaction.id} already acknowledged`);
      return true; // Return true since interaction is already acknowledged
    }
    console.error(`Failed to defer interaction ${interaction.id}:`, error);
    return false;
  }
}

/**
 * Safely reply to an interaction with proper error handling
 * @param {Interaction} interaction - Discord interaction
 * @param {Object} options - Reply options
 * @returns {Promise<boolean>} Success status
 */
async function safeReply(interaction, options = {}) {
  try {
    if (interaction.replied) {
      console.warn(`Interaction ${interaction.id} already replied`);
      return false;
    }
    
    // Use flags instead of ephemeral for better compatibility
    const replyOptions = {
      flags: options.ephemeral ? 64 : undefined, // 64 = EPHEMERAL flag
      ...options
    };
    
    if (interaction.deferred) {
      await interaction.editReply(replyOptions);
    } else {
      await interaction.reply(replyOptions);
    }
    
    console.log(`Successfully replied to interaction ${interaction.id}`);
    return true;
  } catch (error) {
    console.error(`Failed to reply to interaction ${interaction.id}:`, error);
    return false;
  }
}

/**
 * Safely send an error response to an interaction
 * @param {Interaction} interaction - Discord interaction
 * @param {string} message - Error message to send
 * @param {boolean} ephemeral - Whether response should be ephemeral
 * @returns {Promise<boolean>} Success status
 */
async function safeErrorReply(interaction, message = 'An error occurred while processing your request.', ephemeral = true) {
  const errorOptions = {
    content: message,
    flags: ephemeral ? 64 : undefined // 64 = EPHEMERAL flag
  };
  
  return await safeReply(interaction, errorOptions);
}

/**
 * Check if an interaction can be responded to
 * @param {Interaction} interaction - Discord interaction
 * @returns {boolean} Whether interaction can be responded to
 */
function canRespond(interaction) {
  return !interaction.replied && !interaction.deferred;
}

/**
 * Check if an interaction is expired (older than 15 minutes)
 * @param {Interaction} interaction - Discord interaction
 * @returns {boolean} Whether interaction is expired
 */
function isExpired(interaction) {
  const now = Date.now();
  const interactionTime = interaction.createdTimestamp;
  const fifteenMinutes = 15 * 60 * 1000; // 15 minutes in milliseconds
  
  return (now - interactionTime) > fifteenMinutes;
}

/**
 * Validate interaction context (guild, member, permissions)
 * @param {Interaction} interaction - Discord interaction
 * @param {Object} requirements - Validation requirements
 * @returns {Object} Validation result
 */
function validateContext(interaction, requirements = {}) {
  const result = {
    valid: true,
    errors: []
  };
  
  // Check if guild is required
  if (requirements.requireGuild && !interaction.guild) {
    result.valid = false;
    result.errors.push('This command can only be used in a server.');
  }
  
  // Check if member exists
  if (requirements.requireMember && !interaction.member) {
    result.valid = false;
    result.errors.push('Member information not available.');
  }
  
  // Check for required role
  if (requirements.requireRole && interaction.member) {
    const hasRole = interaction.member.roles && 
                   interaction.member.roles.cache && 
                   interaction.member.roles.cache.has(requirements.requireRole);
    
    if (!hasRole) {
      result.valid = false;
      result.errors.push(requirements.roleErrorMessage || 'You do not have permission to use this command.');
    }
  }
  
  return result;
}

/**
 * Wrapper for command execution with built-in error handling and validation
 * @param {Interaction} interaction - Discord interaction
 * @param {Function} commandFunction - Command function to execute
 * @param {Object} options - Execution options
 */
async function executeWithSafety(interaction, commandFunction, options = {}) {
  try {
    // Immediately defer if required
    if (options.deferReply !== false) {
      const deferred = await safeDeferReply(interaction, { ephemeral: options.ephemeral !== false });
      if (!deferred && !options.allowNonDeferred) {
        console.error(`Failed to defer interaction ${interaction.id}, aborting command execution`);
        return;
      }
    }
    
    // Validate context if requirements provided
    if (options.requirements) {
      const validation = validateContext(interaction, options.requirements);
      if (!validation.valid) {
        await safeErrorReply(interaction, validation.errors.join('\n'), true);
        return;
      }
    }
    
    // Execute the command function
    await commandFunction(interaction);
    
  } catch (error) {
    console.error(`Error in command execution for ${interaction.commandName || 'unknown'}:`, error);
    console.error('Error stack:', error.stack);
    
    // Send error response
    await safeErrorReply(interaction, 'An error occurred while processing your request.');
  }
}

module.exports = {
  safeDeferReply,
  safeReply,
  safeErrorReply,
  canRespond,
  isExpired,
  validateContext,
  executeWithSafety
};