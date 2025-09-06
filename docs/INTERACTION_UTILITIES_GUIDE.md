# Interaction Utilities Usage Guide

## Quick Start

Import the utilities in your command file:
```javascript
const { executeWithSafety, safeDeferReply, safeReply } = require('../utils/interaction');
```

## Common Patterns

### 1. Basic Command with Auto-Defer
```javascript
async execute(interaction) {
  await executeWithSafety(interaction, async (interaction) => {
    // Your command logic here
    await interaction.editReply({ content: 'Command completed!' });
  }, { ephemeral: true });
}
```

### 2. Command with Permission Requirements
```javascript
async execute(interaction) {
  const requirements = {
    requireGuild: true,
    requireMember: true,
    requireRole: config.getCommissionerRoleId(),
    roleErrorMessage: '❌ Only commissioners can use this command.'
  };

  await executeWithSafety(interaction, async (interaction) => {
    // Protected command logic here
  }, { requirements, ephemeral: true });
}
```

### 3. Button Interaction Handler
```javascript
async handleButton(interaction) {
  const deferred = await safeDeferReply(interaction, { ephemeral: true });
  if (!deferred) return;
  
  try {
    // Button logic here
    await interaction.editReply({ content: 'Button handled!' });
  } catch (error) {
    console.error('Button error:', error);
    await safeErrorReply(interaction, 'Button interaction failed.');
  }
}
```

### 4. Custom Validation Before Execute
```javascript
async execute(interaction) {
  const validation = validateContext(interaction, {
    requireGuild: true,
    requireMember: true
  });
  
  if (!validation.valid) {
    await safeReply(interaction, {
      content: validation.errors.join('\\n'),
      ephemeral: true
    });
    return;
  }
  
  // Continue with command...
}
```

## Function Reference

### executeWithSafety(interaction, commandFunction, options)
**Options:**
- `deferReply: boolean` - Auto-defer reply (default: true)
- `ephemeral: boolean` - Make responses ephemeral (default: false)  
- `requirements: object` - Context validation requirements
- `allowNonDeferred: boolean` - Continue if defer fails (default: false)

### safeDeferReply(interaction, options)
**Options:**
- `ephemeral: boolean` - Make deferred response ephemeral

**Returns:** `Promise<boolean>` - Success status

### safeReply(interaction, options)
**Options:**
- `content: string` - Message content
- `embeds: Array` - Message embeds
- `components: Array` - Message components
- `ephemeral: boolean` - Make response ephemeral

### validateContext(interaction, requirements)
**Requirements:**
- `requireGuild: boolean` - Must be in a guild
- `requireMember: boolean` - Must have member data
- `requireRole: string` - Required role ID
- `roleErrorMessage: string` - Custom error for missing role

**Returns:** `{ valid: boolean, errors: string[] }`

## Best Practices

1. **Always use executeWithSafety()** for new commands
2. **Check defer status** in button/modal handlers
3. **Use flags instead of ephemeral** (`flags: 64`)
4. **Validate context early** for guild-only commands
5. **Handle errors gracefully** with safeErrorReply()

## Migration Pattern

### Before:
```javascript
async execute(interaction) {
  await interaction.deferReply({ ephemeral: true });
  
  try {
    // command logic
  } catch (error) {
    await interaction.editReply({ content: 'Error!' });
  }
}
```

### After:
```javascript
async execute(interaction) {
  await executeWithSafety(interaction, async (interaction) => {
    // command logic (error handling is automatic)
  }, { ephemeral: true });
}
```