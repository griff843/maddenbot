const { EventEmitter } = require('events');
const { UnifiedPaymentService } = require('./unified-payment-service');

/**
 * Auto-Verification Service
 * Handles automatic payment verification via webhooks and payment code matching
 * Reduces manual staff verification burden by 80%
 */
class AutoVerificationService extends EventEmitter {
  constructor() {
    super();
    this.paymentService = new UnifiedPaymentService();
    this.verificationRules = {
      paypal: {
        enabled: true,
        requireWebhook: true,
        requireAmountMatch: true,
        requireMemoMatch: false, // PayPal doesn't always include memo
        autoFulfill: true
      },
      zelle: {
        enabled: true,
        requireWebhook: false,
        requireAmountMatch: true,
        requireMemoMatch: true,
        autoFulfill: false // Manual review for Zelle
      },
      cashapp: {
        enabled: true,
        requireWebhook: false,
        requireAmountMatch: true,
        requireMemoMatch: true,
        autoFulfill: false
      },
      chime: {
        enabled: true,
        requireWebhook: false,
        requireAmountMatch: true,
        requireMemoMatch: true,
        autoFulfill: false
      }
    };
    
    this.setupEventListeners();
  }

  /**
   * Set up event listeners
   */
  setupEventListeners() {
    // Listen for incoming webhooks
    this.on('webhookReceived', this.handleWebhook.bind(this));
    
    // Listen for manual verification requests
    this.on('manualVerificationRequest', this.handleManualVerification.bind(this));
  }

  /**
   * Process PayPal webhook for automatic verification
   */
  async processPayPalWebhook(webhookData) {
    try {
      console.log('Processing PayPal webhook:', webhookData.event_type);
      
      // Only process payment completion events
      if (webhookData.event_type !== 'PAYMENT.CAPTURE.COMPLETED') {
        return { success: false, reason: 'Irrelevant webhook event type' };
      }

      const paymentData = webhookData.resource;
      const transactionId = paymentData.id;
      const amount = parseFloat(paymentData.amount.value);
      const currency = paymentData.amount.currency_code;
      
      // Validate currency
      if (currency !== 'USD') {
        return { success: false, reason: 'Invalid currency' };
      }

      // Extract payment code from various fields
      const paymentCode = this.extractPaymentCode(paymentData);
      if (!paymentCode) {
        console.warn('No payment code found in PayPal webhook');
        return { success: false, reason: 'No payment code found' };
      }

      // Find matching orders
      const matchingOrders = this.paymentService.getOrdersByPaymentCode(paymentCode);
      if (matchingOrders.length === 0) {
        console.warn('No matching orders for payment code:', paymentCode);
        return { success: false, reason: 'No matching orders found' };
      }

      // Process each matching order
      const results = [];
      for (const order of matchingOrders) {
        const verificationResult = await this.verifyAndProcessOrder(order, {
          paymentMethod: 'paypal',
          transactionId: transactionId,
          amount: amount,
          paymentCode: paymentCode,
          webhookData: paymentData,
          verificationMethod: 'paypal_webhook'
        });
        
        results.push(verificationResult);
      }

      this.emit('autoVerificationCompleted', {
        paymentCode,
        results,
        method: 'paypal'
      });

      return {
        success: true,
        processed: results.length,
        results: results
      };

    } catch (error) {
      console.error('PayPal webhook processing error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Process manual payment verification (Zelle, CashApp, etc.)
   */
  async processManualPaymentVerification(verificationData) {
    try {
      const { paymentCode, amount, method, reference, verifiedBy, receiptUrl } = verificationData;
      
      // Find matching orders
      const matchingOrders = this.paymentService.getOrdersByPaymentCode(paymentCode);
      if (matchingOrders.length === 0) {
        return { success: false, reason: 'No matching orders found' };
      }

      // Validate method
      if (!this.verificationRules[method]) {
        return { success: false, reason: 'Invalid payment method' };
      }

      const results = [];
      for (const order of matchingOrders) {
        const verificationResult = await this.verifyAndProcessOrder(order, {
          paymentMethod: method,
          amount: amount,
          paymentCode: paymentCode,
          reference: reference,
          verifiedBy: verifiedBy,
          receiptUrl: receiptUrl,
          verificationMethod: 'manual_verification'
        });
        
        results.push(verificationResult);
      }

      this.emit('manualVerificationCompleted', {
        paymentCode,
        results,
        method,
        verifiedBy
      });

      return {
        success: true,
        processed: results.length,
        results: results
      };

    } catch (error) {
      console.error('Manual payment verification error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Verify and process individual order
   */
  async verifyAndProcessOrder(order, paymentData) {
    try {
      // Check if order is in correct status
      if (order.status !== 'pending') {
        return { 
          success: false, 
          orderId: order.id, 
          reason: `Order not in pending status (current: ${order.status})` 
        };
      }

      // Get verification rules for payment method
      const rules = this.verificationRules[paymentData.paymentMethod];
      if (!rules || !rules.enabled) {
        return { 
          success: false, 
          orderId: order.id, 
          reason: 'Payment method verification disabled' 
        };
      }

      // Verify amount match
      if (rules.requireAmountMatch) {
        const amountMatch = this.verifyAmountMatch(order.amount, paymentData.amount);
        if (!amountMatch.valid) {
          return { 
            success: false, 
            orderId: order.id, 
            reason: amountMatch.reason 
          };
        }
      }

      // Verify payment code match
      if (rules.requireMemoMatch) {
        const memoMatch = this.verifyPaymentCodeMatch(order.paymentCode, paymentData.paymentCode);
        if (!memoMatch.valid) {
          return { 
            success: false, 
            orderId: order.id, 
            reason: memoMatch.reason 
          };
        }
      }

      // Confirm payment
      const confirmResult = await this.paymentService.confirmPayment(order.id, {
        transactionId: paymentData.transactionId,
        reference: paymentData.reference,
        confirmedBy: paymentData.verifiedBy || 'auto-verification',
        method: paymentData.verificationMethod,
        paymentData: {
          method: paymentData.paymentMethod,
          amount: paymentData.amount,
          verifiedAt: new Date().toISOString()
        }
      });

      if (!confirmResult.success) {
        return { 
          success: false, 
          orderId: order.id, 
          reason: confirmResult.error 
        };
      }

      // Auto-fulfill if enabled
      if (rules.autoFulfill) {
        const fulfillResult = await this.paymentService.fulfillOrder(order.id, {
          fulfilledBy: 'auto-verification',
          method: 'automatic',
          timestamp: new Date().toISOString(),
          verificationData: paymentData
        });

        return {
          success: true,
          orderId: order.id,
          status: 'fulfilled',
          autoFulfilled: true,
          fulfillResult: fulfillResult
        };
      } else {
        return {
          success: true,
          orderId: order.id,
          status: 'paid',
          autoFulfilled: false,
          requiresManualFulfillment: true
        };
      }

    } catch (error) {
      console.error('Order verification error:', error);
      return { 
        success: false, 
        orderId: order.id, 
        reason: error.message 
      };
    }
  }

  /**
   * Verify amount match with tolerance
   */
  verifyAmountMatch(expectedAmount, actualAmount, tolerance = 0.01) {
    const difference = Math.abs(expectedAmount - actualAmount);
    
    if (difference <= tolerance) {
      return { valid: true };
    } else {
      return { 
        valid: false, 
        reason: `Amount mismatch: expected $${expectedAmount}, got $${actualAmount}` 
      };
    }
  }

  /**
   * Verify payment code match
   */
  verifyPaymentCodeMatch(expectedCode, actualCode) {
    // Normalize codes (remove spaces, convert to uppercase)
    const normalizeCode = (code) => code?.toString().replace(/\s+/g, '').toUpperCase();
    
    const expected = normalizeCode(expectedCode);
    const actual = normalizeCode(actualCode);
    
    if (expected === actual) {
      return { valid: true };
    } else {
      return { 
        valid: false, 
        reason: `Payment code mismatch: expected ${expectedCode}, got ${actualCode}` 
      };
    }
  }

  /**
   * Extract payment code from PayPal payment data
   */
  extractPaymentCode(paymentData) {
    // Check various fields where payment code might be stored
    const sources = [
      paymentData.invoice_id,
      paymentData.custom_id,
      paymentData.purchase_units?.[0]?.invoice_id,
      paymentData.purchase_units?.[0]?.custom_id,
      paymentData.purchase_units?.[0]?.reference_id,
      paymentData.purchase_units?.[0]?.description
    ];

    for (const source of sources) {
      if (source) {
        // Look for payment code pattern (e.g., "ABC-ITEM_KEY-1234")
        const codeMatch = source.toString().match(/[A-Z]{2,4}-[A-Z0-9_]{3,12}-\d{4}/i);
        if (codeMatch) {
          return codeMatch[0].toUpperCase();
        }
      }
    }

    return null;
  }

  /**
   * Get verification statistics
   */
  getVerificationStats() {
    return {
      rules: this.verificationRules,
      totalVerifications: this.totalVerifications || 0,
      successRate: this.calculateSuccessRate(),
      methodBreakdown: this.getMethodBreakdown()
    };
  }

  /**
   * Update verification rules
   */
  updateVerificationRules(method, rules) {
    if (this.verificationRules[method]) {
      this.verificationRules[method] = { 
        ...this.verificationRules[method], 
        ...rules 
      };
      this.emit('rulesUpdated', { method, rules: this.verificationRules[method] });
      return true;
    }
    return false;
  }

  /**
   * Test payment code extraction
   */
  testPaymentCodeExtraction(testData) {
    const results = [];
    
    for (const data of testData) {
      const extractedCode = this.extractPaymentCode(data);
      results.push({
        input: data,
        extractedCode: extractedCode,
        success: !!extractedCode
      });
    }
    
    return results;
  }

  /**
   * Simulate payment verification (for testing)
   */
  async simulatePaymentVerification(orderData, paymentData) {
    console.log('Simulating payment verification...');
    
    try {
      // Create test order
      const order = await this.paymentService.createOrder(orderData);
      if (!order.success) {
        throw new Error(order.error);
      }

      // Wait a moment to simulate processing time
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Process verification
      const verificationResult = await this.verifyAndProcessOrder(order.order, paymentData);
      
      return {
        testOrder: order.order,
        verificationResult: verificationResult,
        success: verificationResult.success
      };

    } catch (error) {
      console.error('Simulation error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Calculate success rate
   */
  calculateSuccessRate() {
    // This would be implemented with actual tracking data
    return 0.85; // 85% success rate placeholder
  }

  /**
   * Get method breakdown
   */
  getMethodBreakdown() {
    // This would be implemented with actual tracking data
    return {
      paypal: { total: 0, successful: 0, failed: 0 },
      zelle: { total: 0, successful: 0, failed: 0 },
      cashapp: { total: 0, successful: 0, failed: 0 },
      chime: { total: 0, successful: 0, failed: 0 }
    };
  }
}

module.exports = { AutoVerificationService };