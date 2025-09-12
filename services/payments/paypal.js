const https = require('https');
const crypto = require('crypto');
const config = require('../../config');

/**
 * PayPal Orders API v2 Service
 * 
 * Provides comprehensive PayPal integration for the UNIT MAD Dev Shop bot:
 * - Order creation and capture
 * - Webhook signature verification  
 * - Environment switching (sandbox/live)
 * - Robust error handling and logging
 * 
 * @class PayPalService
 */
class PayPalService {
  constructor() {
    this.environment = process.env.PAYPAL_ENV || 'sandbox';
    this.clientId = process.env.PAYPAL_CLIENT_ID;
    this.clientSecret = process.env.PAYPAL_CLIENT_SECRET;
    this.webhookId = process.env.PAYPAL_WEBHOOK_ID;
    this.baseUrl = process.env.PUBLIC_BASE_URL;
    
    // PayPal API endpoints
    this.apiBase = this.environment === 'live' 
      ? 'https://api.paypal.com'
      : 'https://api.sandbox.paypal.com';
    
    this.webApiBase = this.environment === 'live'
      ? 'https://ipnpb.paypal.com'
      : 'https://ipnpb.sandbox.paypal.com';

    // Cache for access tokens
    this.accessToken = null;
    this.tokenExpiry = null;

    this.validateEnvironment();
  }

  /**
   * Validate required environment variables
   * @private
   */
  validateEnvironment() {
    const required = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PUBLIC_BASE_URL'];
    const missing = required.filter(key => !process.env[key]);
    
    if (missing.length > 0) {
      // In test mode with missing vars, initialize with defaults
      if (config.isTestMode()) {
        console.log('[TEST MODE] Using default PayPal test configuration');
        this.clientId = this.clientId || 'test_client_id';
        this.clientSecret = this.clientSecret || 'test_client_secret';
        this.baseUrl = this.baseUrl || 'https://test.localhost';
        return;
      }
      
      throw new Error(`Missing required PayPal environment variables: ${missing.join(', ')}`);
    }

    if (config.isTestMode()) {
      console.log('[TEST MODE] PayPal Service initialized:', {
        environment: this.environment,
        apiBase: this.apiBase,
        clientId: this.clientId?.substring(0, 8) + '...',
        webhookConfigured: !!this.webhookId
      });
    }
  }

  /**
   * Generate access token for PayPal API authentication
   * @private
   * @returns {Promise<string>} Access token
   */
  async getAccessToken() {
    // Return cached token if still valid
    if (this.accessToken && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.accessToken;
    }

    const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    
    try {
      const response = await this.makeRequest('/v1/oauth2/token', {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${auth}`,
          'Accept': 'application/json',
          'Accept-Language': 'en_US',
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials'
      });

      this.accessToken = response.access_token;
      // Cache token for 90% of its lifetime to account for clock skew
      this.tokenExpiry = Date.now() + (response.expires_in * 900);

      if (config.isTestMode()) {
        console.log('[TEST MODE] PayPal access token obtained, expires in:', response.expires_in, 'seconds');
      }

      return this.accessToken;
    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] PayPal access token error:', error);
      }
      throw new Error(`Failed to obtain PayPal access token: ${error.message}`);
    }
  }


  /**
   * Create PayPal order for dev shop purchase
   * @param {Object} params Order parameters
   * @param {string} params.userId Discord user ID
   * @param {string} params.teamId Team identifier
   * @param {string} params.itemKey Dev shop item key
   * @param {number} params.amount Order amount in USD
   * @param {string} params.description Item description
   * @returns {Promise<Object>} Order creation result with orderId and approveUrl
   */
  async createOrder({ userId, teamId, itemKey, amount, description }) {
    try {
      if (config.isTestMode()) {
        console.log('[TEST MODE] Creating PayPal order:', { userId, teamId, itemKey, amount, description });
      }

      // Input validation
      if (!userId || !itemKey || !amount || amount <= 0) {
        throw new Error('Missing required order parameters: userId, itemKey, amount');
      }

      const nonce = this.generateNonce();
      const customId = `${userId}|${itemKey}|${nonce}`;
      const accessToken = await this.getAccessToken();

      const orderData = {
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: customId,
          description: description || `Dev Shop: ${itemKey}`,
          amount: {
            currency_code: 'USD',
            value: amount.toFixed(2)
          },
          payee: {
            merchant_id: this.clientId
          }
        }],
        application_context: {
          brand_name: 'UNIT MAD Dev Shop',
          locale: 'en-US',
          landing_page: 'LOGIN',
          user_action: 'PAY_NOW',
          return_url: `${this.baseUrl}/paypal/success`,
          cancel_url: `${this.baseUrl}/paypal/cancel`
        }
      };

      const response = await this.makeRequest('/v2/checkout/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
          'PayPal-Request-Id': `order-${customId}-${Date.now()}`,
          'Prefer': 'return=representation'
        },
        body: JSON.stringify(orderData)
      });

      // Extract approval URL
      const approveUrl = response.links?.find(link => link.rel === 'approve')?.href;
      if (!approveUrl) {
        throw new Error('No approval URL returned from PayPal');
      }

      if (config.isTestMode()) {
        console.log('[TEST MODE] PayPal order created:', {
          orderId: response.id,
          status: response.status,
          customId: customId,
          approveUrl: approveUrl
        });
      }

      return {
        orderId: response.id,
        approveUrl: approveUrl,
        customId: customId,
        status: response.status,
        amount: amount,
        currency: 'USD'
      };

    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] PayPal order creation failed:', {
          error: error.message,
          params: { userId, teamId, itemKey, amount, description }
        });
      }
      throw new Error(`PayPal order creation failed: ${error.message}`);
    }
  }

  /**
   * Capture PayPal order payment
   * @param {string} orderId PayPal order ID
   * @returns {Promise<Object>} Capture result
   */
  async captureOrder(orderId) {
    try {
      if (config.isTestMode()) {
        console.log('[TEST MODE] Capturing PayPal order:', orderId);
      }

      if (!orderId) {
        throw new Error('Order ID is required for capture');
      }

      const accessToken = await this.getAccessToken();

      const response = await this.makeRequest(`/v2/checkout/orders/${orderId}/capture`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
          'PayPal-Request-Id': `capture-${orderId}-${Date.now()}`,
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({})
      });

      if (config.isTestMode()) {
        console.log('[TEST MODE] PayPal order captured:', {
          orderId: response.id,
          status: response.status,
          captureId: response.purchase_units?.[0]?.payments?.captures?.[0]?.id
        });
      }

      // Parse custom_id for correlation
      const customId = response.purchase_units?.[0]?.custom_id;
      const correlationData = this.parseCustomId(customId);

      return {
        orderId: response.id,
        status: response.status,
        customId: customId,
        correlationData: correlationData,
        captureId: response.purchase_units?.[0]?.payments?.captures?.[0]?.id,
        amount: response.purchase_units?.[0]?.payments?.captures?.[0]?.amount?.value,
        currency: response.purchase_units?.[0]?.payments?.captures?.[0]?.amount?.currency_code,
        captureTime: response.purchase_units?.[0]?.payments?.captures?.[0]?.create_time
      };

    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] PayPal order capture failed:', {
          error: error.message,
          orderId: orderId
        });
      }
      throw new Error(`PayPal order capture failed: ${error.message}`);
    }
  }

  /**
   * Get order details from PayPal
   * @param {string} orderId PayPal order ID
   * @returns {Promise<Object>} Order details
   */
  async getOrderDetails(orderId) {
    try {
      if (config.isTestMode()) {
        console.log('[TEST MODE] Fetching PayPal order details:', orderId);
      }

      if (!orderId) {
        throw new Error('Order ID is required');
      }

      const accessToken = await this.getAccessToken();

      const response = await this.makeRequest(`/v2/checkout/orders/${orderId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        }
      });

      // Parse custom_id for correlation
      const customId = response.purchase_units?.[0]?.custom_id;
      const correlationData = this.parseCustomId(customId);

      if (config.isTestMode()) {
        console.log('[TEST MODE] PayPal order details retrieved:', {
          orderId: response.id,
          status: response.status,
          customId: customId
        });
      }

      return {
        orderId: response.id,
        status: response.status,
        customId: customId,
        correlationData: correlationData,
        amount: response.purchase_units?.[0]?.amount?.value,
        currency: response.purchase_units?.[0]?.amount?.currency_code,
        description: response.purchase_units?.[0]?.description,
        createTime: response.create_time,
        updateTime: response.update_time,
        links: response.links
      };

    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] PayPal order details fetch failed:', {
          error: error.message,
          orderId: orderId
        });
      }
      throw new Error(`Failed to get PayPal order details: ${error.message}`);
    }
  }

  /**
   * Verify PayPal webhook signature
   * @param {Object} headers HTTP request headers
   * @param {string} body Raw request body
   * @returns {Promise<Object>} Verification result
   */
  async verifyWebhook(headers, body) {
    try {
      if (config.isTestMode()) {
        console.log('[TEST MODE] Verifying PayPal webhook signature');
      }

      if (!this.webhookId) {
        throw new Error('PAYPAL_WEBHOOK_ID not configured');
      }

      if (!headers || !body) {
        throw new Error('Headers and body are required for webhook verification');
      }

      const accessToken = await this.getAccessToken();

      // PayPal webhook verification payload
      const verificationData = {
        auth_algo: headers['paypal-auth-algo'],
        cert_id: headers['paypal-cert-id'],
        transmission_id: headers['paypal-transmission-id'],
        transmission_sig: headers['paypal-transmission-sig'],
        transmission_time: headers['paypal-transmission-time'],
        webhook_id: this.webhookId,
        webhook_event: JSON.parse(body)
      };

      const response = await this.makeRequest('/v1/notifications/verify-webhook-signature', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify(verificationData)
      });

      if (config.isTestMode()) {
        console.log('[TEST MODE] PayPal webhook verification result:', {
          status: response.verification_status,
          webhookId: this.webhookId
        });
      }

      const isValid = response.verification_status === 'SUCCESS';
      
      return {
        verified: isValid,
        status: response.verification_status,
        webhookEvent: verificationData.webhook_event
      };

    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] PayPal webhook verification failed:', {
          error: error.message,
          headers: headers ? Object.keys(headers) : 'missing'
        });
      }
      throw new Error(`PayPal webhook verification failed: ${error.message}`);
    }
  }


  /**
   * Make HTTP request to PayPal API
   * @private
   * @param {string} endpoint API endpoint
   * @param {Object} options Request options
   * @returns {Promise<Object>} Response data
   */
  async makeRequest(endpoint, options = {}) {
    return new Promise((resolve, reject) => {
      const url = new URL(endpoint, this.apiBase);
      const requestOptions = {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: options.method || 'GET',
        headers: {
          'User-Agent': 'UNIT-MAD-Bot/1.0',
          'Accept': 'application/json',
          ...options.headers
        },
        timeout: 30000 // 30 second timeout
      };

      const req = https.request(requestOptions, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const responseData = data ? JSON.parse(data) : {};

            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(responseData);
            } else {
              // Enhanced PayPal error handling
              const error = new Error(
                responseData.message || 
                responseData.error_description || 
                `PayPal API error: ${res.statusCode}`
              );
              error.statusCode = res.statusCode;
              error.response = responseData;
              reject(error);
            }
          } catch (parseError) {
            reject(new Error(`Failed to parse PayPal response: ${parseError.message}`));
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('PayPal API request timeout (30s)'));
      });

      req.on('error', (error) => {
        reject(new Error(`PayPal API request failed: ${error.message}`));
      });

      if (options.body) {
        req.write(options.body);
      }

      req.end();
    });
  }

  /**
   * Parse custom_id for correlation data (exposed for testing)
   * @param {string} customId Custom ID string
   * @returns {Object|null} Parsed correlation data
   */
  parseCustomId(customId) {
    if (!customId) return null;

    try {
      const parts = customId.split('|');
      if (parts.length >= 3) {
        return {
          userId: parts[0],
          itemKey: parts[1],
          nonce: parts[2]
        };
      }
    } catch (error) {
      if (config.isTestMode()) {
        console.error('[TEST MODE] Failed to parse custom_id:', customId, error);
      }
    }

    return null;
  }

  /**
   * Generate nonce for custom_id correlation (exposed for testing)
   * @returns {string} Random nonce
   */
  generateNonce() {
    return crypto.randomBytes(8).toString('hex');
  }

  /**
   * Get PayPal environment info for debugging
   * @returns {Object} Environment information
   */
  getEnvironmentInfo() {
    return {
      environment: this.environment,
      apiBase: this.apiBase,
      clientIdConfigured: !!this.clientId,
      clientSecretConfigured: !!this.clientSecret,
      webhookConfigured: !!this.webhookId,
      baseUrlConfigured: !!this.baseUrl,
      testMode: config.isTestMode()
    };
  }
}

module.exports = new PayPalService();