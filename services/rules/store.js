/**
 * Rules Storage Service
 * Handles persistent storage, versioning, and CRUD operations for rules
 */

const fs = require('fs').promises;
const path = require('path');
const RulesNormalizer = require('./normalize');
const RulesSectioner = require('./sectioner');

class RulesStore {
  constructor() {
    this.rulesPath = path.join(process.cwd(), 'storage', 'rules.json');
    this.changelogPath = path.join(process.cwd(), 'storage', 'rules_changelog.json');
    this._cache = null;
    this._changelogCache = null;
    this._lastModified = null;
  }

  /**
   * Initialize storage files if they don't exist
   */
  async initialize() {
    try {
      // Ensure storage directory exists
      const storageDir = path.dirname(this.rulesPath);
      await fs.mkdir(storageDir, { recursive: true });

      // Initialize rules file if it doesn't exist
      try {
        await fs.access(this.rulesPath);
      } catch {
        const initialRules = {
          version: '1.0.0',
          updatedAt: new Date().toISOString(),
          sections: {}
        };
        await fs.writeFile(this.rulesPath, JSON.stringify(initialRules, null, 2));
      }

      // Initialize changelog file if it doesn't exist
      try {
        await fs.access(this.changelogPath);
      } catch {
        await fs.writeFile(this.changelogPath, JSON.stringify([], null, 2));
      }

      // Load initial cache
      await this.loadRules();
    } catch (error) {
      console.error('Failed to initialize rules storage:', error);
      throw error;
    }
  }

  /**
   * Load rules from storage with caching
   * @param {boolean} forceReload - Force reload from disk
   * @returns {Object} - Rules data
   */
  async loadRules(forceReload = false) {
    try {
      if (!forceReload && this._cache) {
        // Check if file was modified
        const stats = await fs.stat(this.rulesPath);
        if (this._lastModified && stats.mtime <= this._lastModified) {
          return this._cache;
        }
      }

      const data = await fs.readFile(this.rulesPath, 'utf-8');
      const parsed = JSON.parse(data);
      
      // Validate structure
      if (!parsed.sections || typeof parsed.sections !== 'object') {
        throw new Error('Invalid rules data structure');
      }

      const stats = await fs.stat(this.rulesPath);
      this._cache = parsed;
      this._lastModified = stats.mtime;

      return this._cache;
    } catch (error) {
      console.error('Failed to load rules:', error);
      // Return default structure on error
      return {
        version: '1.0.0',
        updatedAt: new Date().toISOString(),
        sections: {}
      };
    }
  }

  /**
   * Save rules to storage
   * @param {Object} rulesData - Complete rules data
   * @returns {boolean} - Success status
   */
  async saveRules(rulesData) {
    try {
      // Validate data structure
      if (!rulesData || !rulesData.sections) {
        throw new Error('Invalid rules data structure');
      }

      // Update metadata
      const dataToSave = {
        ...rulesData,
        updatedAt: new Date().toISOString()
      };

      await fs.writeFile(this.rulesPath, JSON.stringify(dataToSave, null, 2));
      
      // Update cache
      this._cache = dataToSave;
      this._lastModified = new Date();

      return true;
    } catch (error) {
      console.error('Failed to save rules:', error);
      return false;
    }
  }

  /**
   * Get all sections
   * @returns {Object} - All sections
   */
  getAllSections() {
    if (!this._cache) {
      // Synchronous fallback - try to load from cache or return empty
      try {
        const data = require(this.rulesPath);
        return data.sections || {};
      } catch {
        return {};
      }
    }
    return this._cache.sections || {};
  }

  /**
   * Get section names in order
   * @returns {Array} - Ordered section names
   */
  getAllSectionNames() {
    const sections = this.getAllSections();
    return Object.entries(sections)
      .sort(([, a], [, b]) => (a.order || 999) - (b.order || 999))
      .map(([key]) => key);
  }

  /**
   * Get specific section
   * @param {string} sectionKey - Section key
   * @returns {Object|null} - Section data or null
   */
  getSection(sectionKey) {
    const sections = this.getAllSections();
    return sections[sectionKey] || null;
  }

  /**
   * Set/update a section
   * @param {string} sectionKey - Section key
   * @param {string} content - Section content
   * @param {Object} changeMetadata - Change metadata for logging
   * @returns {boolean} - Success status
   */
  async setSection(sectionKey, content, changeMetadata = {}) {
    try {
      const rules = await this.loadRules();
      
      // Normalize content
      const normalizedContent = RulesNormalizer.normalize(content);
      
      // Validate content
      const validation = RulesNormalizer.validate(normalizedContent);
      if (!validation.isValid) {
        console.error('Content validation failed:', validation.issues);
        return false;
      }

      // Determine if this is a new section or update
      const isNewSection = !rules.sections[sectionKey];
      const oldContent = isNewSection ? null : rules.sections[sectionKey].content;

      // Update section
      if (!rules.sections[sectionKey]) {
        rules.sections[sectionKey] = {
          title: this.generateTitleFromKey(sectionKey),
          order: Object.keys(rules.sections).length + 1
        };
      }

      rules.sections[sectionKey].content = normalizedContent;

      // Save rules
      const success = await this.saveRules(rules);
      
      if (success) {
        // Log change
        await this.logChange({
          action: isNewSection ? 'create' : 'update',
          section: sectionKey,
          sectionTitle: rules.sections[sectionKey].title,
          oldContent: oldContent,
          newContent: normalizedContent,
          ...changeMetadata,
          timestamp: new Date().toISOString()
        });
      }

      return success;
    } catch (error) {
      console.error('Failed to set section:', error);
      return false;
    }
  }

  /**
   * Delete a section
   * @param {string} sectionKey - Section key
   * @param {Object} changeMetadata - Change metadata
   * @returns {boolean} - Success status
   */
  async deleteSection(sectionKey, changeMetadata = {}) {
    try {
      const rules = await this.loadRules();
      
      if (!rules.sections[sectionKey]) {
        return false; // Section doesn't exist
      }

      const oldSection = rules.sections[sectionKey];
      delete rules.sections[sectionKey];

      const success = await this.saveRules(rules);
      
      if (success) {
        await this.logChange({
          action: 'delete',
          section: sectionKey,
          sectionTitle: oldSection.title,
          oldContent: oldSection.content,
          ...changeMetadata,
          timestamp: new Date().toISOString()
        });
      }

      return success;
    } catch (error) {
      console.error('Failed to delete section:', error);
      return false;
    }
  }

  /**
   * Search rules content
   * @param {string} query - Search query
   * @param {number} maxResults - Maximum results to return
   * @returns {Array} - Search results
   */
  searchRules(query, maxResults = 5) {
    if (!query || query.length < 2) {
      return [];
    }

    const sections = this.getAllSections();
    const results = [];
    const searchTerm = query.toLowerCase();

    for (const [key, section] of Object.entries(sections)) {
      if (!section.content) continue;

      const content = section.content.toLowerCase();
      const titleMatch = section.title.toLowerCase().includes(searchTerm);
      
      // Find all matches in content
      let searchIndex = 0;
      while (searchIndex < content.length && results.length < maxResults) {
        const matchIndex = content.indexOf(searchTerm, searchIndex);
        if (matchIndex === -1) break;

        // Create snippet around match
        const snippetStart = Math.max(0, matchIndex - 50);
        const snippetEnd = Math.min(content.length, matchIndex + searchTerm.length + 50);
        const snippet = section.content.substring(snippetStart, snippetEnd);

        results.push({
          section: key,
          sectionTitle: section.title,
          snippet: snippet.trim(),
          matchIndex: matchIndex,
          titleMatch: titleMatch
        });

        searchIndex = matchIndex + 1;
      }
    }

    // Sort results: title matches first, then by match position
    results.sort((a, b) => {
      if (a.titleMatch && !b.titleMatch) return -1;
      if (!a.titleMatch && b.titleMatch) return 1;
      return a.matchIndex - b.matchIndex;
    });

    return results.slice(0, maxResults);
  }

  /**
   * Export rules in specified format
   * @param {string} format - Export format ('json' or 'markdown')
   * @returns {string} - Exported content
   */
  exportRules(format = 'json') {
    const rules = this.getAllSections();

    if (format === 'json') {
      return JSON.stringify({
        exportedAt: new Date().toISOString(),
        version: this._cache?.version || '1.0.0',
        sections: rules
      }, null, 2);
    }

    if (format === 'markdown') {
      let markdown = `# League Rules\n\nExported on: ${new Date().toLocaleDateString()}\n\n`;
      
      const orderedSections = Object.entries(rules)
        .sort(([, a], [, b]) => (a.order || 999) - (b.order || 999));

      for (const [key, section] of orderedSections) {
        markdown += `## ${section.title}\n\n`;
        markdown += `${section.content}\n\n---\n\n`;
      }

      return markdown;
    }

    throw new Error('Unsupported export format');
  }

  /**
   * Load changelog
   * @returns {Array} - Changelog entries
   */
  async loadChangelog() {
    try {
      if (this._changelogCache) {
        return this._changelogCache;
      }

      const data = await fs.readFile(this.changelogPath, 'utf-8');
      this._changelogCache = JSON.parse(data);
      return this._changelogCache;
    } catch (error) {
      console.error('Failed to load changelog:', error);
      return [];
    }
  }

  /**
   * Log a change to the changelog
   * @param {Object} change - Change entry
   * @returns {boolean} - Success status
   */
  async logChange(change) {
    try {
      const changelog = await this.loadChangelog();
      changelog.unshift(change); // Add to beginning

      // Keep only last 100 entries
      if (changelog.length > 100) {
        changelog.splice(100);
      }

      await fs.writeFile(this.changelogPath, JSON.stringify(changelog, null, 2));
      this._changelogCache = changelog;
      return true;
    } catch (error) {
      console.error('Failed to log change:', error);
      return false;
    }
  }

  /**
   * Import sections from raw rules text
   * @param {string} rawRules - Raw rules text
   * @param {Object} importMetadata - Import metadata
   * @returns {boolean} - Success status
   */
  async importFromRawRules(rawRules, importMetadata = {}) {
    try {
      const parsedSections = RulesSectioner.parseRawRules(rawRules);
      const validation = RulesSectioner.validateSections(parsedSections);

      if (!validation.isValid) {
        console.error('Parsed sections validation failed:', validation.issues);
        return false;
      }

      const rules = await this.loadRules();
      const merged = RulesSectioner.mergeSections(rules.sections, parsedSections);
      
      rules.sections = merged;
      const success = await this.saveRules(rules);

      if (success) {
        await this.logChange({
          action: 'import',
          section: 'all',
          sectionTitle: 'Bulk Import',
          newContent: `Imported ${Object.keys(parsedSections).length} sections`,
          ...importMetadata,
          timestamp: new Date().toISOString()
        });
      }

      return success;
    } catch (error) {
      console.error('Failed to import raw rules:', error);
      return false;
    }
  }

  /**
   * Generate title from section key
   * @param {string} key - Section key
   * @returns {string} - Generated title
   */
  generateTitleFromKey(key) {
    const titleMap = {
      gameplay: 'Gameplay Rules',
      streaming: 'Streaming Guidelines',
      trades: 'Trade Regulations',
      scheduling: 'Sim/Scheduling Rules',
      positions: 'Position Changes',
      administration: 'League Operations & Administration',
      penalties: 'Penalties & Strike System',
      bidding: 'Team Bidding & Acquisition'
    };

    return titleMap[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, ' $1');
  }

  /**
   * Get storage statistics
   * @returns {Object} - Storage statistics
   */
  async getStats() {
    try {
      const rules = await this.loadRules();
      const changelog = await this.loadChangelog();
      
      const sections = rules.sections || {};
      const sectionCount = Object.keys(sections).length;
      
      let totalContent = 0;
      let totalWords = 0;
      
      for (const section of Object.values(sections)) {
        if (section.content) {
          totalContent += section.content.length;
          totalWords += section.content.split(/\s+/).length;
        }
      }

      const stats = await fs.stat(this.rulesPath);
      
      return {
        sectionCount,
        totalCharacters: totalContent,
        totalWords,
        changelogEntries: changelog.length,
        fileSize: stats.size,
        lastModified: stats.mtime,
        version: rules.version
      };
    } catch (error) {
      console.error('Failed to get stats:', error);
      return null;
    }
  }
}

// Export singleton instance
module.exports = new RulesStore();