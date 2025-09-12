/**
 * Rules Rendering Service
 * Handles creation of Discord embeds and components for rules display
 */

const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const RulesNormalizer = require('./normalize');

class RulesRenderer {
  /**
   * Render table of contents embed with section selector
   * @param {Object} sections - All rules sections
   * @returns {Object} - Embed and components for ToC
   */
  static renderTableOfContents(sections = null) {
    const rulesStore = require('./store');
    const allSections = sections || rulesStore.getAllSections();
    
    const embed = new EmbedBuilder()
      .setTitle('📋 League Rules - Table of Contents')
      .setColor('#0099FF')
      .setDescription('Select a section below to view detailed rules and regulations.')
      .setTimestamp()
      .setFooter({ text: 'Madden CFM League Rules System' });

    // Create sections list in order with better spacing
    const sectionsList = Object.entries(allSections)
      .sort(([, a], [, b]) => (a.order || 999) - (b.order || 999))
      .map(([key, section], index) => {
        const emoji = this.getSectionEmoji(key);
        return `${emoji} **${section.title}**`;
      })
      .join('\n\n'); // Double line break for better spacing

    embed.addFields([
      {
        name: '📚 Available Sections',
        value: sectionsList || 'No sections available',
        inline: false
      },
      {
        name: '\u200b',  // Blank field for spacing
        value: '\u200b',
        inline: false
      },
      {
        name: '⚡ Quick Actions',
        value: '**• View:** Use the dropdown below to view any section\n**• Search:** Use `/rules search` to find specific content\n**• Update:** Commissioners can use `/rules set` to update content',
        inline: false
      }
    ]);

    // Create select menu for section navigation
    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId('rules_section_select')
      .setPlaceholder('Select a rules section to view...')
      .addOptions(
        Object.entries(allSections)
          .sort(([, a], [, b]) => (a.order || 999) - (b.order || 999))
          .map(([key, section]) => ({
            label: section.title,
            value: key,
            description: `View ${section.title.toLowerCase()}`,
            emoji: this.getSectionEmoji(key)
          }))
      );

    const row = new ActionRowBuilder().addComponents(selectMenu);

    return {
      embed,
      components: [row]
    };
  }

  /**
   * Render a specific rules section with pagination
   * @param {Object} section - Section data
   * @param {string} sectionKey - Section key/identifier
   * @param {number} page - Current page number (0-based)
   * @returns {Object} - Embeds and components
   */
  static renderSection(section, sectionKey, page = 0) {
    if (!section || !section.content) {
      const errorEmbed = new EmbedBuilder()
        .setTitle('❌ Section Not Found')
        .setColor('#FF0000')
        .setDescription('The requested rules section could not be found or is empty.')
        .setTimestamp();

      return {
        embeds: [errorEmbed],
        components: []
      };
    }

    const prepared = RulesNormalizer.prepareForDiscord(section.content, 3800);
    const currentPage = Math.max(0, Math.min(page, prepared.pageCount - 1));
    const content = prepared.pages[currentPage];

    const embed = new EmbedBuilder()
      .setTitle(`${this.getSectionEmoji(sectionKey)} ${section.title}`)
      .setColor('#0099FF')
      .setDescription(content)
      .setTimestamp()
      .setFooter({ 
        text: `Rules ▸ ${section.title}${prepared.pageCount > 1 ? ` (p${currentPage + 1}/${prepared.pageCount})` : ''}`
      });

    // Add metadata if multiple pages
    if (prepared.pageCount > 1) {
      embed.addFields([{
        name: 'Navigation',
        value: `Page ${currentPage + 1} of ${prepared.pageCount} • ${prepared.totalCharacters} total characters`,
        inline: true
      }]);
    }

    const components = [];

    // Add navigation buttons for multi-page sections
    if (prepared.pageCount > 1) {
      const navButtons = new ActionRowBuilder();

      // Previous button
      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId(`rules_nav_${sectionKey}_${currentPage - 1}`)
          .setLabel('Previous')
          .setEmoji('⬅️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage === 0)
      );

      // Page indicator (disabled button)
      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId(`rules_page_indicator`)
          .setLabel(`${currentPage + 1}/${prepared.pageCount}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      );

      // Next button
      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId(`rules_nav_${sectionKey}_${currentPage + 1}`)
          .setLabel('Next')
          .setEmoji('➡️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage === prepared.pageCount - 1)
      );

      components.push(navButtons);
    }

    // Add back to ToC button
    const actionButtons = new ActionRowBuilder();
    actionButtons.addComponents(
      new ButtonBuilder()
        .setCustomId('rules_back_to_toc')
        .setLabel('Back to Table of Contents')
        .setEmoji('📋')
        .setStyle(ButtonStyle.Primary)
    );

    components.push(actionButtons);

    return {
      embeds: [embed],
      components
    };
  }

  /**
   * Render search results
   * @param {Array} results - Search results array
   * @param {string} query - Original search query
   * @param {number} page - Current page number (0-based)
   * @returns {Object} - Embeds and components
   */
  static renderSearchResults(results, query, page = 0) {
    const itemsPerPage = 5;
    const startIndex = page * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const pageResults = results.slice(startIndex, endIndex);
    const totalPages = Math.ceil(results.length / itemsPerPage);

    const embed = new EmbedBuilder()
      .setTitle(`🔍 Search Results for "${query}"`)
      .setColor('#00FF00')
      .setTimestamp()
      .setFooter({ 
        text: `Found ${results.length} results • Page ${page + 1} of ${totalPages}`
      });

    if (pageResults.length === 0) {
      embed.setDescription('No results found for your search query.');
      return {
        embeds: [embed],
        components: []
      };
    }

    // Add each result as a field
    for (const result of pageResults) {
      const emoji = this.getSectionEmoji(result.section);
      const preview = result.snippet.length > 200 
        ? result.snippet.substring(0, 197) + '...'
        : result.snippet;

      embed.addFields([{
        name: `${emoji} ${result.sectionTitle}`,
        value: `\`\`\`${preview}\`\`\``,
        inline: false
      }]);
    }

    const components = [];

    // Add pagination if needed
    if (totalPages > 1) {
      const navButtons = new ActionRowBuilder();

      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId(`search_nav_${page - 1}_${Buffer.from(query).toString('base64')}`)
          .setLabel('Previous')
          .setEmoji('⬅️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page === 0)
      );

      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId('search_page_indicator')
          .setLabel(`${page + 1}/${totalPages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      );

      navButtons.addComponents(
        new ButtonBuilder()
          .setCustomId(`search_nav_${page + 1}_${Buffer.from(query).toString('base64')}`)
          .setLabel('Next')
          .setEmoji('➡️')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page === totalPages - 1)
      );

      components.push(navButtons);
    }

    return {
      embeds: [embed],
      components
    };
  }

  /**
   * Get emoji for section type
   * @param {string} sectionKey - Section key
   * @returns {string} - Appropriate emoji
   */
  static getSectionEmoji(sectionKey) {
    const emojiMap = {
      gameplay: '🎮',
      streaming: '📹',
      trades: '💱',  // Changed from 🔄 which might not display
      scheduling: '📅',
      positions: '🏈',
      administration: '⚙️',
      penalties: '⚠️',
      bidding: '💰',
      general: '📋'  // Changed from 📝
    };

    return emojiMap[sectionKey] || '📌';  // Changed default
  }

  /**
   * Render changelog embed
   * @param {Array} changelog - Changelog entries
   * @param {number} limit - Number of entries to show
   * @returns {Object} - Embed and components
   */
  static renderChangelog(changelog, limit = 10) {
    const embed = new EmbedBuilder()
      .setTitle('📝 Rules Changelog')
      .setColor('#FFA500')
      .setTimestamp()
      .setFooter({ text: 'Recent rules changes and updates' });

    if (!changelog || changelog.length === 0) {
      embed.setDescription('No recent changes to display.');
      return {
        embeds: [embed],
        components: []
      };
    }

    const recentChanges = changelog.slice(0, limit);
    
    for (const change of recentChanges) {
      const date = new Date(change.timestamp).toLocaleDateString();
      const emoji = this.getSectionEmoji(change.section);
      
      embed.addFields([{
        name: `${emoji} ${change.section} • ${date}`,
        value: `**By:** ${change.user}\n**Reason:** ${change.reason || 'No reason provided'}`,
        inline: false
      }]);
    }

    if (changelog.length > limit) {
      embed.setDescription(`Showing ${limit} of ${changelog.length} total changes.`);
    }

    return {
      embeds: [embed],
      components: []
    };
  }

  /**
   * Render error embed
   * @param {string} title - Error title
   * @param {string} message - Error message
   * @returns {Object} - Error embed
   */
  static renderError(title, message) {
    const embed = new EmbedBuilder()
      .setTitle(`❌ ${title}`)
      .setColor('#FF0000')
      .setDescription(message)
      .setTimestamp();

    return {
      embeds: [embed],
      components: []
    };
  }

  /**
   * Render success embed
   * @param {string} title - Success title
   * @param {string} message - Success message
   * @returns {Object} - Success embed
   */
  static renderSuccess(title, message) {
    const embed = new EmbedBuilder()
      .setTitle(`✅ ${title}`)
      .setColor('#00FF00')
      .setDescription(message)
      .setTimestamp();

    return {
      embeds: [embed],
      components: []
    };
  }
}

module.exports = RulesRenderer;