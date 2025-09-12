/**
 * Rules Content Normalization Service
 * Normalizes, validates, and formats rules content for storage and display
 */

class RulesNormalizer {
  /**
   * Normalize raw rules content for storage
   * @param {string} content - Raw content to normalize
   * @returns {string} - Normalized content
   */
  static normalize(content) {
    if (!content || typeof content !== 'string') {
      throw new Error('Content must be a non-empty string');
    }

    let normalized = content;

    // Step 1: Normalize line endings
    normalized = normalized.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // Step 2: Preserve intentional formatting while cleaning excess whitespace
    // Split into lines for processing
    let lines = normalized.split('\n');

    // Process each line
    lines = lines.map(line => {
      // Preserve bullet points and numbered lists
      if (line.match(/^\s*[•\-\*]\s/) || line.match(/^\s*\d+\.\s/)) {
        // Keep structure but clean extra spaces
        return line.replace(/^\s+/, '  ').replace(/\s+$/, '');
      }
      
      // Preserve header formatting
      if (line.match(/^\s*\*\*.*\*\*\s*:?\s*$/)) {
        return line.trim();
      }

      // Regular line - trim and clean
      return line.trim();
    });

    // Step 3: Remove excessive blank lines (max 2 consecutive)
    const processedLines = [];
    let blankLineCount = 0;

    for (const line of lines) {
      if (line === '') {
        blankLineCount++;
        if (blankLineCount <= 2) {
          processedLines.push(line);
        }
      } else {
        blankLineCount = 0;
        processedLines.push(line);
      }
    }

    // Step 4: Final normalization
    normalized = processedLines.join('\n');

    // Remove leading/trailing whitespace
    normalized = normalized.trim();

    // Ensure content doesn't exceed reasonable length (50KB)
    if (normalized.length > 50000) {
      throw new Error('Content exceeds maximum length (50KB)');
    }

    return normalized;
  }

  /**
   * Validate content structure and format
   * @param {string} content - Content to validate
   * @returns {Object} - Validation result with isValid and issues
   */
  static validate(content) {
    const result = {
      isValid: true,
      issues: [],
      warnings: []
    };

    if (!content || typeof content !== 'string') {
      result.isValid = false;
      result.issues.push('Content must be a non-empty string');
      return result;
    }

    // Check length constraints
    if (content.length < 10) {
      result.issues.push('Content too short (minimum 10 characters)');
      result.isValid = false;
    }

    if (content.length > 50000) {
      result.issues.push('Content too long (maximum 50KB)');
      result.isValid = false;
    }

    // Check for potentially problematic content
    const suspiciousPatterns = [
      /@everyone/gi,
      /@here/gi,
      /discord\.gg\//gi,
      /<@&?\d+>/g
    ];

    for (const pattern of suspiciousPatterns) {
      if (pattern.test(content)) {
        result.warnings.push(`Potentially problematic content detected: ${pattern.source}`);
      }
    }

    // Check for good structure indicators
    const structureIndicators = {
      hasBulletPoints: /[•\-\*]\s/.test(content),
      hasHeaders: /\*\*.*\*\*/.test(content),
      hasNumberedLists: /^\s*\d+\.\s/m.test(content),
      hasProperParagraphs: content.split('\n\n').length > 1
    };

    let structureScore = 0;
    Object.values(structureIndicators).forEach(indicator => {
      if (indicator) structureScore++;
    });

    if (structureScore === 0) {
      result.warnings.push('Content lacks formatting structure (consider adding bullets, headers, or paragraphs)');
    }

    return result;
  }

  /**
   * Extract section metadata from content
   * @param {string} content - Content to analyze
   * @returns {Object} - Metadata including word count, structure info
   */
  static extractMetadata(content) {
    if (!content || typeof content !== 'string') {
      return null;
    }

    const words = content.split(/\s+/).filter(word => word.length > 0);
    const lines = content.split('\n');
    const nonEmptyLines = lines.filter(line => line.trim().length > 0);

    const bulletPoints = (content.match(/[•\-\*]\s/g) || []).length;
    const numberedItems = (content.match(/^\s*\d+\.\s/gm) || []).length;
    const headers = (content.match(/\*\*.*\*\*/g) || []).length;

    return {
      wordCount: words.length,
      characterCount: content.length,
      lineCount: lines.length,
      nonEmptyLineCount: nonEmptyLines.length,
      structureElements: {
        bulletPoints,
        numberedItems,
        headers
      },
      estimatedReadTime: Math.ceil(words.length / 200) // ~200 words per minute
    };
  }

  /**
   * Prepare content for Discord display
   * @param {string} content - Content to prepare
   * @param {number} maxLength - Maximum length for Discord embed (default 4096)
   * @returns {Object} - Prepared content with pages if needed
   */
  static prepareForDiscord(content, maxLength = 3800) {
    if (!content) return { pages: ['No content available'], pageCount: 1 };

    const normalized = this.normalize(content);
    
    if (normalized.length <= maxLength) {
      return {
        pages: [normalized],
        pageCount: 1,
        totalCharacters: normalized.length
      };
    }

    // Split into pages while preserving structure
    const pages = [];
    const paragraphs = normalized.split('\n\n');
    let currentPage = '';

    for (const paragraph of paragraphs) {
      const potentialPage = currentPage + (currentPage ? '\n\n' : '') + paragraph;
      
      if (potentialPage.length > maxLength && currentPage) {
        // Current page is full, start new page
        pages.push(currentPage.trim());
        currentPage = paragraph;
      } else if (paragraph.length > maxLength) {
        // Single paragraph exceeds limit, need to split further
        if (currentPage) {
          pages.push(currentPage.trim());
          currentPage = '';
        }
        
        // Split long paragraph by lines
        const lines = paragraph.split('\n');
        let tempPage = '';
        
        for (const line of lines) {
          const potentialLine = tempPage + (tempPage ? '\n' : '') + line;
          if (potentialLine.length > maxLength && tempPage) {
            pages.push(tempPage.trim());
            tempPage = line;
          } else {
            tempPage = potentialLine;
          }
        }
        
        currentPage = tempPage;
      } else {
        currentPage = potentialPage;
      }
    }

    if (currentPage.trim()) {
      pages.push(currentPage.trim());
    }

    return {
      pages,
      pageCount: pages.length,
      totalCharacters: normalized.length
    };
  }
}

module.exports = RulesNormalizer;