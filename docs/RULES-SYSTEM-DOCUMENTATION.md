# Rules System Documentation

## Overview
The Rules System is a comprehensive, production-ready module for managing Discord league rules with full CRUD operations, search functionality, and an interactive user interface.

## Features

### Core Functionality
- **Complete CRUD Operations**: Create, Read, Update, Delete rule sections
- **Advanced Search**: Full-text search with snippet highlighting
- **Interactive UI**: Paginated embeds with navigation buttons
- **Modal-based Editing**: Rich text input for rule modifications
- **Export Capabilities**: JSON and Markdown format exports
- **Changelog Tracking**: Full audit trail of all changes
- **Commissioner Controls**: Role-based permissions

### User Interface Features
- **Table of Contents**: Pinned embed with section selector
- **Pagination**: Automatic content splitting for long sections
- **Breadcrumb Navigation**: Clear section/page indicators
- **Search Results**: Top 5 matches with context snippets
- **Component Interactions**: Buttons and select menus

## Command Structure

### `/rules post`
Posts rules to the designated channel (Commissioner only)
- Optional `section` parameter for specific sections
- Creates pinned embed (disabled in TEST_MODE)
- Generates Table of Contents with section selector

### `/rules view`
View rules sections
- Optional `section` parameter
- Shows Table of Contents if no section specified
- Paginated display for long content

### `/rules search`
Search through all rules content
- Required `query` parameter
- Returns top 5 matches with context
- Paginated search results

### `/rules set`
Update rule sections (Commissioner only)
- Required `section` parameter with autocomplete
- Modal-based content input (4000 char limit)
- Optional reason field for changelog
- Pre-fills existing content for editing

### `/rules export`
Export rules in various formats (Commissioner only)
- JSON format with metadata
- Markdown format for documentation
- "Both" option for dual export
- Timestamped filenames

### `/rules changelog`
View recent rule changes
- Optional `limit` parameter (1-50, default 10)
- Shows user, timestamp, and reason for each change
- Chronological order (newest first)

## File Structure

```
services/rules/
├── store.js        # Storage service with versioning
├── render.js       # Discord embed rendering
├── normalize.js    # Content normalization/validation
└── sectioner.js    # Section parsing and management

storage/
├── rules.json           # Main rules data
└── rules_changelog.json # Change history

scripts/
├── initialize-rules.js  # System initialization
└── test-rules-system.js # Comprehensive testing
```

## Storage Format

### rules.json Structure
```json
{
  \"version\": \"1.0.0\",
  \"updatedAt\": \"ISO timestamp\",
  \"sections\": {
    \"section_key\": {
      \"title\": \"Display Title\",
      \"content\": \"Formatted content\",
      \"order\": 1
    }
  }
}
```

### Changelog Entry Format
```json
{
  \"action\": \"create|update|delete|import\",
  \"section\": \"section_key\",
  \"sectionTitle\": \"Display Title\",
  \"user\": \"Discord Tag\",
  \"userId\": \"Discord ID\",
  \"reason\": \"Change reason\",
  \"timestamp\": \"ISO timestamp\",
  \"oldContent\": \"Previous content\",
  \"newContent\": \"New content\"
}
```

## Service Layer

### RulesStore (`services/rules/store.js`)
- **Storage Management**: File I/O with caching
- **CRUD Operations**: Section management
- **Search Engine**: Full-text search with snippets
- **Export Functions**: JSON/Markdown generation
- **Changelog**: Change tracking and retrieval
- **Statistics**: Usage and storage metrics

### RulesRenderer (`services/rules/render.js`)
- **Embed Generation**: Discord-formatted embeds
- **Component Creation**: Buttons and select menus
- **Pagination**: Multi-page content handling
- **Search Results**: Formatted result display
- **Error Handling**: User-friendly error messages

### RulesNormalizer (`services/rules/normalize.js`)
- **Content Cleaning**: Whitespace and formatting
- **Validation**: Structure and length checks
- **Discord Prep**: Character limit handling
- **Metadata Extraction**: Word count, structure analysis

### RulesSectioner (`services/rules/sectioner.js`)
- **Raw Text Parsing**: Convert unstructured text to sections
- **Section Management**: Merge, reorder, validate
- **Pattern Recognition**: Automatic section detection
- **Content Structuring**: Organize rules by category

## Environment Variables

Required:
- `COMMISSIONER_ROLE_ID`: Role ID for commissioner permissions
- `LG_RULES_CHANNEL_ID`: Channel ID for posting rules

Optional:
- `TEST_MODE`: Set to 'true' to prevent pinning messages

## Permission System

### Commissioner Actions
- Post rules to channel
- Update section content
- Export rules data
- All require `COMMISSIONER_ROLE_ID` or Administrator permissions

### Public Actions
- View rules (all users)
- Search rules (all users)
- Navigate through sections (all users)

## Component Interaction Handling

The system includes comprehensive interaction handlers for:

### Select Menu Interactions
- `rules_section_select`: Navigate to specific sections

### Button Interactions
- `rules_nav_{section}_{page}`: Page navigation
- `rules_back_to_toc`: Return to table of contents
- `search_nav_{page}_{query}`: Search result pagination

### Modal Interactions
- `rules_set_modal_{section}`: Process content updates

## Error Handling & Defensive Coding

- **Input Validation**: All inputs sanitized and validated
- **Permission Checks**: Role verification on protected actions
- **File System Safety**: Proper error handling for I/O operations
- **Content Length**: Automatic truncation and pagination
- **Graceful Degradation**: Fallbacks for missing data

## Testing & Validation

### Initialization Script
```bash
node scripts/initialize-rules.js
```

### Comprehensive Testing
```bash
node scripts/test-rules-system.js
```

Tests include:
- Storage operations
- Search functionality
- Content normalization
- Rendering system
- Section management
- Export capabilities
- Error handling

## Integration with Bot

The rules command is automatically registered and includes:
- Autocomplete for section names
- Component interaction handling
- Proper error responses
- Ephemeral replies for management actions

## Production Considerations

### Performance
- **Caching**: In-memory cache for frequently accessed data
- **Lazy Loading**: Components loaded on demand
- **Efficient Search**: Optimized text searching algorithms

### Security
- **Permission Validation**: Multiple layers of access control
- **Content Sanitization**: XSS and injection prevention
- **File System Safety**: Protected storage operations

### Reliability
- **Backup System**: Changelog serves as change history
- **Atomic Operations**: Consistent state management
- **Error Recovery**: Graceful handling of failures

### Scalability
- **Modular Design**: Easy to extend with new features
- **Configurable Limits**: Adjustable content and search limits
- **Storage Optimization**: Efficient JSON structure

## Usage Examples

### Basic Rule Viewing
```
/rules view section:gameplay
```

### Searching Rules
```
/rules search query:bidding
```

### Updating Rules (Commissioner)
```
/rules set section:penalties
[Modal appears for content input]
```

### Posting to Channel (Commissioner)
```
/rules post
[Posts Table of Contents to #lg-rules]
```

### Exporting Data (Commissioner)
```
/rules export format:both
[Receives JSON and Markdown files]
```

This comprehensive system provides all the functionality specified in the requirements while maintaining production-ready standards for reliability, security, and user experience.