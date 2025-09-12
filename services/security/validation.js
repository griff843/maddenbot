const { body, validationResult, check, param, query } = require('express-validator');
const DOMPurify = require('isomorphic-dompurify');

/**
 * Input Validation and Sanitization Service
 * 
 * Provides comprehensive input validation and sanitization for all user inputs
 * to protect against injection attacks, XSS, and malicious data.
 * 
 * Features:
 * - Express-validator based validation rules
 * - DOMPurify for XSS protection
 * - Custom sanitization functions
 * - Validation result formatting
 * - Security-focused validation rules
 * - Comprehensive error handling
 */
class ValidationService {
  constructor() {
    this.maxStringLength = 10000;
    this.maxArrayLength = 1000;
    this.allowedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    this.allowedFileTypes = [...this.allowedImageTypes, 'application/pdf'];
  }

  /**
   * Validation rules for different input types
   */
  get rules() {
    return {
      // Discord user validation
      discordUserId: [
        check('userId')
          .isLength({ min: 17, max: 19 })
          .withMessage('Discord user ID must be 17-19 characters')
          .matches(/^\d+$/)
          .withMessage('Discord user ID must be numeric')
          .customSanitizer(value => this.sanitizeString(value))
      ],

      // Transaction validation
      transactionId: [
        check('transactionId')
          .isUUID()
          .withMessage('Transaction ID must be a valid UUID')
          .customSanitizer(value => this.sanitizeString(value))
      ],

      // Payment amount validation
      paymentAmount: [
        check('amount')
          .isFloat({ min: 0.01, max: 10000.00 })
          .withMessage('Amount must be between $0.01 and $10,000.00')
          .toFloat()
      ],

      // Payment method validation
      paymentMethod: [
        check('paymentMethod')
          .isIn(['paypal', 'venmo', 'cashapp', 'zelle', 'manual'])
          .withMessage('Invalid payment method')
          .customSanitizer(value => this.sanitizeString(value))
      ],

      // URL validation for payment proofs
      proofUrl: [
        check('proofUrl')
          .isURL({
            protocols: ['http', 'https'],
            require_protocol: true
          })
          .withMessage('Proof URL must be a valid HTTP/HTTPS URL')
          .isLength({ max: 2000 })
          .withMessage('URL too long')
          .customSanitizer(value => this.sanitizeUrl(value))
      ],

      // Text input validation (comments, notes, etc.)
      textInput: [
        check('text')
          .isLength({ max: this.maxStringLength })
          .withMessage(`Text too long (max ${this.maxStringLength} characters)`)
          .customSanitizer(value => this.sanitizeText(value))
      ],

      // Email validation
      email: [
        check('email')
          .isEmail()
          .withMessage('Must be a valid email address')
          .normalizeEmail()
          .isLength({ max: 254 })
          .withMessage('Email too long')
          .customSanitizer(value => this.sanitizeEmail(value))
      ],

      // Team ID validation
      teamId: [
        check('teamId')
          .matches(/^[A-Z]{2,4}$/)
          .withMessage('Team ID must be 2-4 uppercase letters')
          .customSanitizer(value => this.sanitizeString(value))
      ],

      // Player name validation
      playerName: [
        check('playerName')
          .isLength({ min: 2, max: 100 })
          .withMessage('Player name must be 2-100 characters')
          .matches(/^[a-zA-Z\s\-\.\']+$/)
          .withMessage('Player name contains invalid characters')
          .customSanitizer(value => this.sanitizePlayerName(value))
      ],

      // Webhook data validation
      webhookData: [
        body()
          .isObject()
          .withMessage('Webhook data must be an object'),
        check('event_type')
          .isString()
          .isLength({ min: 1, max: 100 })
          .withMessage('Event type required')
          .customSanitizer(value => this.sanitizeString(value)),
        check('resource.id')
          .optional()
          .isString()
          .isLength({ max: 100 })
          .customSanitizer(value => this.sanitizeString(value))
      ],

      // File upload validation
      fileUpload: [
        check('fileType')
          .isIn(this.allowedFileTypes)
          .withMessage('Invalid file type'),
        check('fileSize')
          .isInt({ min: 1, max: 10485760 }) // 10MB max
          .withMessage('File size must be between 1 byte and 10MB')
      ],

      // Search query validation
      searchQuery: [
        check('query')
          .isLength({ min: 1, max: 200 })
          .withMessage('Search query must be 1-200 characters')
          .customSanitizer(value => this.sanitizeSearchQuery(value))
      ],

      // Pagination validation
      pagination: [
        check('page')
          .optional()
          .isInt({ min: 1, max: 1000 })
          .withMessage('Page must be 1-1000')
          .toInt(),
        check('limit')
          .optional()
          .isInt({ min: 1, max: 100 })
          .withMessage('Limit must be 1-100')
          .toInt()
      ],

      // Date range validation
      dateRange: [
        check('startDate')
          .optional()
          .isISO8601()
          .withMessage('Start date must be valid ISO8601 format')
          .toDate(),
        check('endDate')
          .optional()
          .isISO8601()
          .withMessage('End date must be valid ISO8601 format')
          .toDate()
          .custom((endDate, { req }) => {
            if (req.body.startDate && endDate <= req.body.startDate) {
              throw new Error('End date must be after start date');
            }
            return true;
          })
      ]
    };
  }

  /**
   * Validate and sanitize request data
   * 
   * @param {Array} rules - Validation rules to apply
   * @returns {Function} Express middleware
   */
  validate(rules) {
    return async (req, res, next) => {
      try {
        // Run all validation rules
        await Promise.all(rules.map(rule => rule.run(req)));

        // Check for validation errors
        const errors = validationResult(req);
        
        if (!errors.isEmpty()) {
          const formattedErrors = this.formatValidationErrors(errors.array());
          
          // Log validation failures for security monitoring
          console.warn('Validation failed:', {
            ip: req.ip,
            userAgent: req.get('User-Agent'),
            path: req.path,
            errors: formattedErrors,
            timestamp: new Date().toISOString()
          });

          return res.status(400).json({
            error: 'Validation failed',
            details: formattedErrors,
            timestamp: new Date().toISOString()
          });
        }

        next();
      } catch (error) {
        console.error('Validation middleware error:', error);
        res.status(500).json({
          error: 'Validation error',
          timestamp: new Date().toISOString()
        });
      }
    };
  }

  /**
   * Sanitize string input
   * 
   * @param {string} input - Input string
   * @returns {string} Sanitized string
   */
  sanitizeString(input) {
    if (typeof input !== 'string') return '';
    
    // Remove null bytes and control characters
    let sanitized = input.replace(/[\x00-\x1f\x7f]/g, '');
    
    // Limit length
    sanitized = sanitized.substring(0, this.maxStringLength);
    
    // Trim whitespace
    sanitized = sanitized.trim();
    
    return sanitized;
  }

  /**
   * Sanitize HTML/text input to prevent XSS
   * 
   * @param {string} input - Input text
   * @returns {string} Sanitized text
   */
  sanitizeText(input) {
    if (typeof input !== 'string') return '';
    
    // Use DOMPurify to remove XSS vectors
    let sanitized = DOMPurify.sanitize(input, { 
      ALLOWED_TAGS: [],
      ALLOWED_ATTR: [],
      KEEP_CONTENT: true
    });
    
    // Additional sanitization
    sanitized = this.sanitizeString(sanitized);
    
    // Remove potential script injections
    sanitized = sanitized.replace(/<script[^>]*>.*?<\/script>/gi, '');
    sanitized = sanitized.replace(/javascript:/gi, '');
    sanitized = sanitized.replace(/on\w+\s*=/gi, '');
    
    return sanitized;
  }

  /**
   * Sanitize URL input
   * 
   * @param {string} url - Input URL
   * @returns {string} Sanitized URL
   */
  sanitizeUrl(url) {
    if (typeof url !== 'string') return '';
    
    try {
      const parsedUrl = new URL(url);
      
      // Only allow HTTP/HTTPS
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return '';
      }
      
      // Remove dangerous query parameters
      const dangerousParams = ['javascript', 'data', 'vbscript'];
      for (const param of dangerousParams) {
        parsedUrl.searchParams.delete(param);
      }
      
      return parsedUrl.toString();
    } catch (error) {
      return '';
    }
  }

  /**
   * Sanitize email input
   * 
   * @param {string} email - Input email
   * @returns {string} Sanitized email
   */
  sanitizeEmail(email) {
    if (typeof email !== 'string') return '';
    
    // Basic sanitization
    let sanitized = email.toLowerCase().trim();
    
    // Remove dangerous characters
    sanitized = sanitized.replace(/[<>()[\]\\,;:\s@"]/g, (match) => {
      // Only allow @ symbol
      return match === '@' ? match : '';
    });
    
    return sanitized;
  }

  /**
   * Sanitize player name
   * 
   * @param {string} name - Player name
   * @returns {string} Sanitized name
   */
  sanitizePlayerName(name) {
    if (typeof name !== 'string') return '';
    
    // Allow letters, spaces, hyphens, dots, apostrophes
    let sanitized = name.replace(/[^a-zA-Z\s\-\.']/g, '');
    
    // Normalize whitespace
    sanitized = sanitized.replace(/\s+/g, ' ').trim();
    
    // Title case
    sanitized = sanitized.replace(/\w\S*/g, (txt) => 
      txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase()
    );
    
    return sanitized;
  }

  /**
   * Sanitize search query
   * 
   * @param {string} query - Search query
   * @returns {string} Sanitized query
   */
  sanitizeSearchQuery(query) {
    if (typeof query !== 'string') return '';
    
    // Remove SQL injection patterns
    let sanitized = query.replace(/['";\\]/g, '');
    
    // Remove potential NoSQL injection patterns
    sanitized = sanitized.replace(/\$\w+/g, '');
    
    // Basic XSS prevention
    sanitized = this.sanitizeText(sanitized);
    
    return sanitized;
  }

  /**
   * Format validation errors for API response
   * 
   * @param {Array} errors - Express-validator errors
   * @returns {Array} Formatted errors
   */
  formatValidationErrors(errors) {
    return errors.map(error => ({
      field: error.param,
      message: error.msg,
      value: this.sanitizeErrorValue(error.value),
      location: error.location
    }));
  }

  /**
   * Sanitize error values to prevent information leakage
   * 
   * @param {*} value - Error value
   * @returns {*} Sanitized value
   */
  sanitizeErrorValue(value) {
    if (typeof value === 'string' && value.length > 100) {
      return value.substring(0, 100) + '...';
    }
    
    // Don't expose sensitive patterns
    if (typeof value === 'string') {
      if (value.includes('password') || value.includes('token') || value.includes('key')) {
        return '[REDACTED]';
      }
    }
    
    return value;
  }

  /**
   * Create custom validation chain
   * 
   * @param {string} field - Field name
   * @param {Object} options - Validation options
   * @returns {Array} Validation chain
   */
  createValidationChain(field, options = {}) {
    const chain = [check(field)];
    
    // Add common validations
    if (options.required !== false) {
      chain.push(check(field).notEmpty().withMessage(`${field} is required`));
    }
    
    if (options.maxLength) {
      chain.push(check(field).isLength({ max: options.maxLength })
        .withMessage(`${field} must be at most ${options.maxLength} characters`));
    }
    
    if (options.minLength) {
      chain.push(check(field).isLength({ min: options.minLength })
        .withMessage(`${field} must be at least ${options.minLength} characters`));
    }
    
    if (options.pattern) {
      chain.push(check(field).matches(options.pattern)
        .withMessage(`${field} format is invalid`));
    }
    
    if (options.sanitizer) {
      chain.push(check(field).customSanitizer(options.sanitizer));
    }
    
    return chain;
  }

  /**
   * Validate Discord interaction data
   * 
   * @param {Object} interaction - Discord interaction
   * @returns {Object} Validation result
   */
  validateDiscordInteraction(interaction) {
    const errors = [];
    
    if (!interaction.user || !interaction.user.id) {
      errors.push('Invalid user data in interaction');
    }
    
    if (interaction.user.id && !/^\d{17,19}$/.test(interaction.user.id)) {
      errors.push('Invalid Discord user ID format');
    }
    
    if (interaction.guild && interaction.guild.id && !/^\d{17,19}$/.test(interaction.guild.id)) {
      errors.push('Invalid Discord guild ID format');
    }
    
    if (interaction.channel && interaction.channel.id && !/^\d{17,19}$/.test(interaction.channel.id)) {
      errors.push('Invalid Discord channel ID format');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Security headers validation middleware
   */
  validateSecurityHeaders() {
    return (req, res, next) => {
      const warnings = [];
      
      // Check for required security headers on sensitive endpoints
      if (req.path.includes('/webhook') || req.path.includes('/api')) {
        if (!req.get('User-Agent')) {
          warnings.push('Missing User-Agent header');
        }
        
        if (!req.get('Content-Type')) {
          warnings.push('Missing Content-Type header');
        }
      }
      
      // Log warnings but don't block request
      if (warnings.length > 0) {
        console.warn('Security header warnings:', {
          path: req.path,
          ip: req.ip,
          warnings,
          timestamp: new Date().toISOString()
        });
      }
      
      next();
    };
  }

  /**
   * Get validation statistics
   * 
   * @returns {Object} Statistics
   */
  getStats() {
    return {
      maxStringLength: this.maxStringLength,
      maxArrayLength: this.maxArrayLength,
      allowedImageTypes: this.allowedImageTypes,
      allowedFileTypes: this.allowedFileTypes,
      availableRules: Object.keys(this.rules)
    };
  }
}

module.exports = { ValidationService };