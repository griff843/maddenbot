/**
 * Rules Section Parser and Management Service
 * Handles parsing raw rules into sections and section management
 */

class RulesSectioner {
  /**
   * Parse raw rules text into structured sections
   * @param {string} rawRules - Raw rules text
   * @returns {Object} - Structured sections object
   */
  static parseRawRules(rawRules) {
    if (!rawRules || typeof rawRules !== 'string') {
      throw new Error('Raw rules must be a non-empty string');
    }

    const sections = {};
    
    // Define section patterns and their mapping
    const sectionPatterns = [
      {
        key: 'gameplay',
        title: 'Gameplay Rules',
        patterns: [
          /gameplay\s+rules?/i,
          /simulation\s+rules?/i,
          /game\s+rules?/i,
          /playing\s+rules?/i
        ]
      },
      {
        key: 'streaming',
        title: 'Streaming Guidelines',
        patterns: [
          /streaming\s+(rules?|guidelines?)/i,
          /broadcast\s+(rules?|guidelines?)/i,
          /stream\s+requirements/i
        ]
      },
      {
        key: 'trades',
        title: 'Trade Regulations',
        patterns: [
          /trade\s+(rules?|regulations?)/i,
          /trading\s+policy/i,
          /transaction\s+rules?/i
        ]
      },
      {
        key: 'scheduling',
        title: 'Sim/Scheduling Rules',
        patterns: [
          /scheduling\s+(rules?|policy)/i,
          /sim\s+(rules?|schedule)/i,
          /advance\s+(rules?|schedule)/i,
          /timing\s+requirements/i
        ]
      },
      {
        key: 'positions',
        title: 'Position Changes',
        patterns: [
          /position\s+change/i,
          /roster\s+changes?/i,
          /player\s+positions?/i
        ]
      },
      {
        key: 'administration',
        title: 'League Operations & Administration',
        patterns: [
          /league\s+(operations?|admin)/i,
          /administration\s+rules?/i,
          /management\s+policy/i,
          /operational\s+guidelines?/i
        ]
      },
      {
        key: 'penalties',
        title: 'Penalties & Strike System',
        patterns: [
          /penalties?/i,
          /strike\s+system/i,
          /disciplin/i,
          /violations?/i,
          /enforcement/i
        ]
      },
      {
        key: 'bidding',
        title: 'Team Bidding & Acquisition',
        patterns: [
          /bidding\s+(rules?|wars?)/i,
          /team\s+(acquisition|bidding)/i,
          /auction\s+rules?/i,
          /team\s+sales?/i
        ]
      }
    ];

    // Split raw rules into potential sections
    const lines = rawRules.split('\n');
    let currentSection = null;
    let currentContent = [];
    let order = 1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      if (!line) {
        if (currentContent.length > 0) {
          currentContent.push('');
        }
        continue;
      }

      // Check if this line could be a section header
      let matchedSection = null;
      for (const section of sectionPatterns) {
        for (const pattern of section.patterns) {
          if (pattern.test(line)) {
            matchedSection = section;
            break;
          }
        }
        if (matchedSection) break;
      }

      if (matchedSection && (line.length < 100 || this.looksLikeHeader(line))) {
        // Save previous section if exists
        if (currentSection && currentContent.length > 0) {
          sections[currentSection.key] = {
            title: currentSection.title,
            content: this.cleanSectionContent(currentContent.join('\n')),
            order: order++
          };
        }

        // Start new section
        currentSection = matchedSection;
        currentContent = [];
      } else if (currentSection) {
        // Add to current section
        currentContent.push(line);
      } else if (!currentSection && line.length > 20) {
        // If no section identified yet and line has substantial content,
        // start with a default section (likely gameplay)
        currentSection = sectionPatterns[0]; // Default to gameplay
        currentContent = [line];
      }
    }

    // Save final section
    if (currentSection && currentContent.length > 0) {
      sections[currentSection.key] = {
        title: currentSection.title,
        content: this.cleanSectionContent(currentContent.join('\n')),
        order: order++
      };
    }

    // If no sections were found, create a single general section
    if (Object.keys(sections).length === 0) {
      sections.general = {
        title: 'General Rules',
        content: this.cleanSectionContent(rawRules),
        order: 1
      };
    }

    return sections;
  }

  /**
   * Check if a line looks like a section header
   * @param {string} line - Line to check
   * @returns {boolean} - Whether line appears to be a header
   */
  static looksLikeHeader(line) {
    // Headers are usually:
    // - Shorter than 100 characters
    // - May have special formatting (**, ##, etc.)
    // - May be in ALL CAPS
    // - May have colons or other punctuation
    
    if (line.length > 100) return false;
    
    const headerIndicators = [
      /^\*\*.*\*\*$/, // Bold formatting
      /^#+\s/, // Markdown headers
      /^[A-Z\s\&\-\(\)]{5,}:?\s*$/, // ALL CAPS
      /^[A-Z][a-z]+(\s+[A-Z][a-z]*)*:?\s*$/, // Title Case
      /:$/ // Ends with colon
    ];

    return headerIndicators.some(pattern => pattern.test(line));
  }

  /**
   * Clean and format section content
   * @param {string} content - Raw section content
   * @returns {string} - Cleaned content
   */
  static cleanSectionContent(content) {
    if (!content) return '';

    let cleaned = content;

    // Remove excessive whitespace
    cleaned = cleaned.replace(/\n\s*\n\s*\n/g, '\n\n');
    
    // Trim each line
    cleaned = cleaned.split('\n').map(line => line.trim()).join('\n');
    
    // Remove leading/trailing whitespace
    cleaned = cleaned.trim();

    // Ensure minimum content
    if (cleaned.length < 10) {
      cleaned = 'Content to be updated';
    }

    return cleaned;
  }

  /**
   * Merge new sections with existing sections
   * @param {Object} existingSections - Current sections
   * @param {Object} newSections - New sections to merge
   * @returns {Object} - Merged sections
   */
  static mergeSections(existingSections, newSections) {
    const merged = { ...existingSections };
    
    for (const [key, section] of Object.entries(newSections)) {
      if (merged[key]) {
        // Update existing section, preserve order if not specified
        merged[key] = {
          ...merged[key],
          ...section,
          order: section.order || merged[key].order
        };
      } else {
        // Add new section
        merged[key] = section;
      }
    }

    return merged;
  }

  /**
   * Reorder sections based on provided order array
   * @param {Object} sections - Sections to reorder
   * @param {Array} orderArray - Array of section keys in desired order
   * @returns {Object} - Reordered sections
   */
  static reorderSections(sections, orderArray) {
    const reordered = {};
    
    // First, add sections in the specified order
    orderArray.forEach((key, index) => {
      if (sections[key]) {
        reordered[key] = {
          ...sections[key],
          order: index + 1
        };
      }
    });

    // Then add any remaining sections
    let nextOrder = orderArray.length + 1;
    for (const [key, section] of Object.entries(sections)) {
      if (!reordered[key]) {
        reordered[key] = {
          ...section,
          order: nextOrder++
        };
      }
    }

    return reordered;
  }

  /**
   * Validate section structure
   * @param {Object} sections - Sections to validate
   * @returns {Object} - Validation result
   */
  static validateSections(sections) {
    const result = {
      isValid: true,
      issues: [],
      warnings: []
    };

    if (!sections || typeof sections !== 'object') {
      result.isValid = false;
      result.issues.push('Sections must be an object');
      return result;
    }

    const sectionKeys = Object.keys(sections);
    
    if (sectionKeys.length === 0) {
      result.isValid = false;
      result.issues.push('At least one section is required');
      return result;
    }

    for (const [key, section] of Object.entries(sections)) {
      if (!section.title || typeof section.title !== 'string') {
        result.issues.push(`Section '${key}' missing or invalid title`);
        result.isValid = false;
      }

      if (!section.content || typeof section.content !== 'string') {
        result.issues.push(`Section '${key}' missing or invalid content`);
        result.isValid = false;
      }

      if (section.content && section.content.length < 10) {
        result.warnings.push(`Section '${key}' has very short content`);
      }

      if (!section.order || typeof section.order !== 'number') {
        result.warnings.push(`Section '${key}' missing or invalid order`);
      }
    }

    return result;
  }
}

module.exports = RulesSectioner;