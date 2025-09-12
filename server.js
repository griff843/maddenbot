require('dotenv').config();
const express = require('express');
const rateLimit = require('express-rate-limit');
const { setupWebhookRoute } = require('./routes/paypal-webhook');
const config = require('./config');
const { SecurityManager } = require('./services/security');

/**
 * Express Server for Webhook Handling
 * 
 * Dedicated Express server for handling PayPal webhooks and other HTTP endpoints.
 * This runs alongside the Discord bot to provide webhook functionality.
 * 
 * Features:
 * - PayPal webhook processing
 * - Rate limiting protection
 * - Security middleware
 * - Health check endpoints
 * - CORS handling
 * - Request logging
 * - Graceful shutdown
 */

class WebhookServer {
  constructor() {
    this.app = express();
    this.server = null;
    this.port = process.env.WEBHOOK_PORT || 3000;
    this.host = process.env.WEBHOOK_HOST || '0.0.0.0';
    
    // Initialize security manager
    this.securityManager = new SecurityManager({
      webhookVerifier: {
        enabled: true,
        maxEventAge: 5 * 60 * 1000, // 5 minutes
        maxProcessedEvents: 10000
      },
      validation: {
        enabled: true,
        maxStringLength: 10000
      },
      rateLimiter: {
        enabled: true,
        redis: {
          enabled: false // Use memory-based for now
        }
      },
      idempotency: {
        enabled: true,
        storageDir: require('path').join(__dirname, 'storage', 'idempotency')
      },
      auditLogger: {
        enabled: true,
        logsDir: require('path').join(__dirname, 'storage', 'security-logs')
      }
    });
    
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  /**
   * Setup middleware for security, parsing, and rate limiting
   */
  setupMiddleware() {
    // Trust proxy for rate limiting behind reverse proxy
    this.app.set('trust proxy', 1);

    // Security middleware from SecurityManager
    // Apply rate limiting to webhook routes
    this.app.use('/webhooks', this.securityManager.getRateLimitMiddleware('/webhooks/paypal', {
      windowMs: 1 * 60 * 1000, // 1 minute
      max: 100, // PayPal webhook limit
      message: 'PayPal webhook rate limit exceeded'
    }));
    
    // Apply general rate limiting to API routes
    this.app.use('/api', this.securityManager.getRateLimitMiddleware('/api', {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100,
      message: 'API rate limit exceeded'
    }));

    // Security headers
    this.app.use((req, res, next) => {
      res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': "default-src 'none'",
        'Permissions-Policy': 'geolocation=(), microphone=(), camera=()'
      });
      next();
    });

    // CORS for webhook endpoints (PayPal specific)
    this.app.use('/webhooks', (req, res, next) => {
      // PayPal webhook IPs (add more as needed)
      const allowedOrigins = [
        'paypal.com',
        'sandbox.paypal.com'
      ];
      
      const origin = req.get('Origin') || req.get('Referer');
      const isAllowed = !origin || allowedOrigins.some(allowed => 
        origin.includes(allowed)
      );
      
      if (isAllowed) {
        res.header('Access-Control-Allow-Origin', origin || '*');
        res.header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
        res.header('Access-Control-Allow-Headers', 
          'Content-Type, paypal-transmission-id, paypal-cert-id, paypal-auth-algo, paypal-transmission-time, paypal-transmission-sig'
        );
      }
      
      if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
      }
      
      next();
    });

    // Request logging with security audit
    this.app.use(async (req, res, next) => {
      const startTime = Date.now();
      
      res.on('finish', async () => {
        const duration = Date.now() - startTime;
        const logLevel = res.statusCode >= 400 ? 'error' : 'info';
        
        console.log(`[Webhook Server] ${req.method} ${req.path} - ${res.statusCode} (${duration}ms)`, {
          ip: req.ip,
          userAgent: req.get('User-Agent'),
          contentLength: req.get('Content-Length') || 0,
          level: logLevel
        });
        
        // Log security events for suspicious activity
        if (res.statusCode >= 400) {
          const severity = res.statusCode >= 500 ? 'HIGH' : res.statusCode === 429 ? 'MEDIUM' : 'LOW';
          await this.securityManager.logSecurityEvent(
            'HTTP_ERROR',
            severity,
            {
              method: req.method,
              path: req.path,
              statusCode: res.statusCode,
              duration,
              contentLength: req.get('Content-Length') || 0
            },
            req
          );
        }
        
        // Log webhook events specifically
        if (req.path.includes('/webhook')) {
          await this.securityManager.logSecurityEvent(
            'WEBHOOK_REQUEST',
            res.statusCode === 200 ? 'LOW' : 'MEDIUM',
            {
              method: req.method,
              path: req.path,
              statusCode: res.statusCode,
              duration,
              verified: req.webhookVerification?.valid || false
            },
            req
          );
        }
      });
      
      next();
    });

    // JSON parsing with size limit
    this.app.use('/webhooks', express.json({ 
      limit: '1mb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      }
    }));

    // URL encoded parsing
    this.app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  }

  /**
   * Setup routes and webhook handlers
   */
  setupRoutes() {
    // Health check endpoint
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        version: process.env.npm_package_version || '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        testMode: config.isTestMode()
      });
    });

    // Root endpoint
    this.app.get('/', (req, res) => {
      res.json({
        service: 'Madden Bot Webhook Server',
        version: process.env.npm_package_version || '1.0.0',
        timestamp: new Date().toISOString(),
        endpoints: [
          'GET /health - Health check',
          'POST /webhooks/paypal - PayPal webhook handler',
          'GET /webhooks/paypal/health - PayPal webhook health check'
        ]
      });
    });

    // Setup PayPal webhook routes
    this.webhookHandler = setupWebhookRoute(this.app);

    // Webhook stats endpoint
    this.app.get('/stats', (req, res) => {
      const stats = this.webhookHandler ? this.webhookHandler.getStats() : {};
      res.json({
        ...stats,
        server: {
          uptime: process.uptime(),
          memory: process.memoryUsage(),
          timestamp: new Date().toISOString()
        }
      });
    });

    // 404 handler for unknown routes
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Not Found',
        path: req.originalUrl,
        timestamp: new Date().toISOString()
      });
    });
  }

  /**
   * Setup error handling middleware
   */
  setupErrorHandling() {
    // Global error handler
    this.app.use((error, req, res, next) => {
      console.error('[Webhook Server] Unhandled error:', error);
      console.error('[Webhook Server] Error stack:', error.stack);
      
      // Don't expose internal errors in production
      const isDevelopment = process.env.NODE_ENV === 'development';
      const errorResponse = {
        error: 'Internal Server Error',
        timestamp: new Date().toISOString()
      };
      
      if (isDevelopment || config.isTestMode()) {
        errorResponse.message = error.message;
        errorResponse.stack = error.stack;
      }
      
      res.status(500).json(errorResponse);
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      console.error('[Webhook Server] Uncaught exception:', error);
      console.error('[Webhook Server] Error stack:', error.stack);
      
      // Graceful shutdown on uncaught exception
      this.shutdown('uncaughtException');
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      console.error('[Webhook Server] Unhandled rejection at:', promise, 'reason:', reason);
      
      // Don't crash on unhandled rejections, but log them
      // In production, you might want to crash and restart
      if (process.env.NODE_ENV === 'production') {
        this.shutdown('unhandledRejection');
      }
    });

    // Graceful shutdown signals
    process.on('SIGINT', () => this.shutdown('SIGINT'));
    process.on('SIGTERM', () => this.shutdown('SIGTERM'));
  }

  /**
   * Start the webhook server
   * 
   * @returns {Promise<void>}
   */
  async start() {
    return new Promise((resolve, reject) => {
      try {
        this.server = this.app.listen(this.port, this.host, () => {
          console.log(`[Webhook Server] Started on ${this.host}:${this.port}`);
          console.log(`[Webhook Server] Environment: ${process.env.NODE_ENV || 'development'}`);
          console.log(`[Webhook Server] Test Mode: ${config.isTestMode() ? 'ENABLED' : 'DISABLED'}`);
          console.log(`[Webhook Server] PayPal Webhook endpoint: http://${this.host}:${this.port}/webhooks/paypal`);
          resolve();
        });

        this.server.on('error', (error) => {
          console.error('[Webhook Server] Server error:', error);
          if (error.code === 'EADDRINUSE') {
            console.error(`[Webhook Server] Port ${this.port} is already in use`);
          }
          reject(error);
        });

      } catch (error) {
        console.error('[Webhook Server] Failed to start:', error);
        reject(error);
      }
    });
  }

  /**
   * Stop the webhook server gracefully
   * 
   * @param {string} reason - Reason for shutdown
   * @returns {Promise<void>}
   */
  async shutdown(reason = 'unknown') {
    console.log(`[Webhook Server] Shutting down gracefully (reason: ${reason})...`);
    
    return new Promise((resolve) => {
      if (this.server) {
        // Stop accepting new connections
        this.server.close((error) => {
          if (error) {
            console.error('[Webhook Server] Error during shutdown:', error);
          } else {
            console.log('[Webhook Server] Shutdown completed successfully');
          }
          resolve();
        });

        // Force close after timeout
        setTimeout(() => {
          console.log('[Webhook Server] Force closing connections...');
          process.exit(reason === 'uncaughtException' ? 1 : 0);
        }, 10000);
      } else {
        resolve();
      }
    });
  }

  /**
   * Get server information
   * 
   * @returns {Object} Server info
   */
  getInfo() {
    return {
      port: this.port,
      host: this.host,
      running: !!this.server,
      uptime: process.uptime()
    };
  }
}

// Export for use in other modules
module.exports = { WebhookServer };

// Start server if this file is run directly
if (require.main === module) {
  const server = new WebhookServer();
  
  server.start()
    .then(() => {
      console.log('[Webhook Server] Server started successfully');
    })
    .catch((error) => {
      console.error('[Webhook Server] Failed to start server:', error);
      process.exit(1);
    });
}