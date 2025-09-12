# Payment System Testing Guide

## Overview

This guide covers the comprehensive testing suite for the Madden Bot payment system, including setup, execution, and validation of all payment flows, security measures, and system integrations.

## Table of Contents

1. [Test Suite Structure](#test-suite-structure)
2. [Prerequisites](#prerequisites)
3. [Environment Setup](#environment-setup)
4. [Running Tests](#running-tests)
5. [Test Categories](#test-categories)
6. [Test Data Management](#test-data-management)
7. [Continuous Integration](#continuous-integration)
8. [Troubleshooting](#troubleshooting)

## Test Suite Structure

```
tests/
├── acceptance/                 # End-to-end acceptance tests
│   ├── payment-flows.test.js   # PayPal and manual payment flows
│   ├── command-integration.test.js # Discord command testing
│   ├── webhook-processing.test.js  # Webhook validation
│   ├── fulfillment-pipeline.test.js # Order fulfillment
│   ├── security-validation.test.js # Security testing
│   └── error-scenarios.test.js     # Error handling
├── performance/                # Performance and load testing
│   └── load-testing.js        # Scalability and performance tests
├── utils/                     # Test utilities and helpers
│   ├── test-data-factory.js  # Test data generation
│   ├── mock-discord-bot.js   # Discord API mocking
│   ├── webhook-event-builder.js # PayPal webhook events
│   ├── security-test-helper.js  # Security testing utilities
│   └── performance-monitor.js   # Performance monitoring
├── setup.js                  # Global test configuration
└── test-runner.js            # Test orchestration and reporting
```

## Prerequisites

### Required Software

- **Node.js** 18+ with npm
- **Jest** testing framework
- **PostgreSQL** (for integration tests)
- **Redis** (for session/cache testing)

### Required Accounts & Credentials

- **PayPal Developer Account**
  - Sandbox client ID and secret
  - Webhook endpoint configuration
- **Discord Developer Application**
  - Bot token and application ID
- **Test Guild/Server** for Discord integration testing

## Environment Setup

### 1. Install Dependencies

```bash
npm install --save-dev jest supertest nock @types/jest
```

### 2. Environment Configuration

Create `.env.test` file:

```env
# Database Configuration
TEST_DB_HOST=localhost
TEST_DB_PORT=5432
TEST_DB_NAME=madden_bot_test
TEST_DB_USER=test_user
TEST_DB_PASSWORD=test_password

# PayPal Configuration (Sandbox)
PAYPAL_CLIENT_ID=your_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_sandbox_client_secret
PAYPAL_BASE_URL=https://api-m.sandbox.paypal.com
PAYPAL_WEBHOOK_ID=your_webhook_id

# Discord Configuration
DISCORD_TOKEN=your_test_bot_token
DISCORD_CLIENT_ID=your_application_id
DISCORD_GUILD_ID=your_test_guild_id

# Test Configuration
NODE_ENV=test
PRESERVE_TEST_DATA=false
API_BASE_URL=http://localhost:3000
WEBHOOK_URL=http://localhost:3000/webhooks/paypal
```

### 3. Database Setup

```bash
# Create test database
createdb madden_bot_test

# Run migrations
npm run migrate:test

# Optional: Seed test data
npm run seed:test
```

### 4. Discord Test Setup

1. Create a test Discord server
2. Invite your test bot with appropriate permissions
3. Create test channels for integration testing
4. Configure webhook URLs for testing

## Running Tests

### Quick Start

```bash
# Run all tests with default settings
npm test

# Run with custom test runner
node tests/test-runner.js
```

### Test Runner Options

```bash
# Run tests in parallel (default)
node tests/test-runner.js --parallel

# Run tests sequentially
node tests/test-runner.js --sequential

# Verbose output with detailed logs
node tests/test-runner.js --verbose

# Stop on first failure
node tests/test-runner.js --bail

# Custom timeout (seconds)
node tests/test-runner.js --timeout 600

# Custom output directory
node tests/test-runner.js --output ./custom-results

# Disable coverage collection
node tests/test-runner.js --no-coverage

# Set number of parallel workers
node tests/test-runner.js --workers 4
```

### Individual Test Categories

```bash
# Payment flow acceptance tests
npm test tests/acceptance/payment-flows.test.js

# Security validation
npm test tests/acceptance/security-validation.test.js

# Performance testing
npm test tests/performance/load-testing.js

# All acceptance tests
npm test tests/acceptance/

# All performance tests
npm test tests/performance/
```

## Test Categories

### 1. Payment Flow Tests (`payment-flows.test.js`)

**Validates complete payment processing:**

- ✅ PayPal order creation and approval
- ✅ Manual payment submission and approval
- ✅ Webhook processing and validation
- ✅ Order fulfillment pipeline
- ✅ Receipt generation and delivery
- ✅ Idempotency protection
- ✅ Error handling and rollback

**Key Test Scenarios:**
- End-to-end PayPal purchase flow
- Manual payment with receipt upload
- Concurrent order processing
- Payment method switching
- Refund and cancellation flows

### 2. Command Integration Tests (`command-integration.test.js`)

**Tests Discord bot interactions:**

- ✅ `/shop` command execution
- ✅ Button interaction handling  
- ✅ Payment method selection
- ✅ Staff management commands
- ✅ Permission validation
- ✅ Error message formatting

**Mock Discord Environment:**
- Simulated Discord interactions
- Mock user permissions
- Fake webhook responses
- Channel message validation

### 3. Webhook Processing Tests (`webhook-processing.test.js`)

**Validates webhook security and processing:**

- ✅ PayPal signature verification
- ✅ Event deduplication
- ✅ Rate limiting protection
- ✅ Malformed payload handling
- ✅ Replay attack prevention
- ✅ Event type validation

### 4. Fulfillment Pipeline Tests (`fulfillment-pipeline.test.js`)

**Tests order completion process:**

- ✅ Dev Shop item application
- ✅ Discord notification delivery
- ✅ Prize pool updates
- ✅ Audit trail creation
- ✅ Rollback mechanisms
- ✅ Data corruption recovery

### 5. Security Validation Tests (`security-validation.test.js`)

**Comprehensive security testing:**

- ✅ SQL injection prevention
- ✅ XSS attack mitigation
- ✅ Command injection blocking
- ✅ Authentication bypass attempts
- ✅ Rate limiting enforcement
- ✅ Input validation
- ✅ Encryption/decryption testing

### 6. Error Scenario Tests (`error-scenarios.test.js`)

**Edge cases and failure conditions:**

- ✅ Network failures and timeouts
- ✅ Service unavailability
- ✅ Database connection issues
- ✅ Memory exhaustion
- ✅ Concurrent access conflicts
- ✅ Data corruption scenarios

### 7. Performance Tests (`load-testing.js`)

**Scalability and performance validation:**

- ✅ Response time benchmarks
- ✅ Throughput testing
- ✅ Concurrent user simulation
- ✅ Memory usage monitoring
- ✅ Database performance
- ✅ Rate limiting effectiveness

## Test Data Management

### Test Data Factory

The `TestDataFactory` class provides centralized test data creation:

```javascript
// Create test users
const users = await global.testDataFactory.createTestUsers(5);

// Create approved manual order
const order = await global.testDataFactory.createApprovedManualOrder({
  userId: 'user123',
  itemKey: 'XF_95',
  amount: 75
});

// Create test purchases
const purchases = await global.testDataFactory.createTestPurchases(
  'user123', 'JAX', 3
);
```

### Data Isolation

- Each test file gets fresh test data
- Automatic cleanup between tests
- No shared state between test suites
- Configurable data preservation for debugging

### Mock Services

```javascript
// Mock Discord bot interactions
const interaction = global.mockDiscordBot.createSlashCommand('shop', {
  subcommand: 'buy',
  options: { item: 'XF_95', player: 'Test Player' }
});

// Mock PayPal webhook events
const webhookEvent = global.webhookEventBuilder.createOrderApprovedEvent({
  id: 'PAYPAL123',
  custom_id: 'user123|XF_95|timestamp'
});

// Security test payloads
const xssTests = global.securityTestHelper.generateXSSTests();
```

## Continuous Integration

### GitHub Actions Workflow

```yaml
name: Payment System Tests

on:
  push:
    branches: [ main, develop ]
  pull_request:
    branches: [ main ]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:13
        env:
          POSTGRES_PASSWORD: test_password
          POSTGRES_DB: madden_bot_test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
    - uses: actions/checkout@v3
    
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '18'
        cache: 'npm'
        
    - name: Install dependencies
      run: npm ci
      
    - name: Setup test database
      run: |
        npm run migrate:test
        npm run seed:test
      
    - name: Run tests
      run: node tests/test-runner.js --verbose --bail
      env:
        PAYPAL_CLIENT_ID: ${{ secrets.PAYPAL_TEST_CLIENT_ID }}
        PAYPAL_CLIENT_SECRET: ${{ secrets.PAYPAL_TEST_CLIENT_SECRET }}
        DISCORD_TOKEN: ${{ secrets.DISCORD_TEST_TOKEN }}
        
    - name: Upload test results
      uses: actions/upload-artifact@v3
      if: always()
      with:
        name: test-results
        path: test-results/
        
    - name: Upload coverage
      uses: codecov/codecov-action@v3
      with:
        file: test-results/coverage/lcov.info
```

### Test Reports

The test runner generates multiple report formats:

- **HTML Report** (`test-results/report.html`) - Visual dashboard
- **JSON Report** (`test-results/results.json`) - Machine-readable results
- **JUnit XML** (`test-results/junit.xml`) - CI/CD integration
- **Markdown Report** (`test-results/README.md`) - Documentation

## Troubleshooting

### Common Issues

#### Test Timeouts

```bash
# Increase timeout for specific tests
node tests/test-runner.js --timeout 900

# Check for hung processes
ps aux | grep node | grep test
```

#### Database Connection Issues

```bash
# Verify test database exists
psql -l | grep madden_bot_test

# Check database connection
npm run db:test:status

# Reset test database
npm run db:test:reset
```

#### PayPal API Issues

```bash
# Verify sandbox credentials
curl -u "CLIENT_ID:CLIENT_SECRET" \
  https://api-m.sandbox.paypal.com/v1/oauth2/token \
  -d "grant_type=client_credentials"

# Check webhook configuration
curl -H "Authorization: Bearer ACCESS_TOKEN" \
  https://api-m.sandbox.paypal.com/v1/notifications/webhooks
```

#### Discord Bot Issues

- Verify bot permissions in test guild
- Check token validity and expiration
- Ensure bot is online and responsive
- Validate webhook URL accessibility

### Debug Mode

```bash
# Enable verbose logging
DEBUG=* node tests/test-runner.js --verbose

# Preserve test data for inspection
PRESERVE_TEST_DATA=true node tests/test-runner.js

# Run single test with debug output
DEBUG=test:* npm test -- --verbose tests/acceptance/payment-flows.test.js
```

### Performance Debugging

```javascript
// Enable performance monitoring
global.performanceMonitor.start();

// Monitor specific function
await global.performanceMonitor.monitorFunction('processPayment', processPayment, args);

// Create performance benchmark
const benchmark = global.performanceMonitor.createBenchmark('orderCreation');
const results = await benchmark.run(() => createOrder());
```

### Memory Leak Detection

```bash
# Run with memory monitoring
node --expose-gc tests/test-runner.js --verbose

# Generate heap snapshots
node --inspect tests/test-runner.js

# Monitor memory usage
node tests/test-runner.js 2>&1 | grep -i memory
```

## Test Validation Checklist

Before deployment, ensure all tests pass:

- [ ] ✅ All payment flows work end-to-end
- [ ] ✅ Security vulnerabilities are blocked
- [ ] ✅ Performance meets requirements
- [ ] ✅ Error scenarios are handled gracefully
- [ ] ✅ Discord integrations function correctly
- [ ] ✅ Webhook processing is secure
- [ ] ✅ Database operations are atomic
- [ ] ✅ Rate limiting is effective
- [ ] ✅ Audit trails are complete
- [ ] ✅ Rollback mechanisms work

## Best Practices

1. **Test Isolation**: Each test should be independent
2. **Realistic Data**: Use representative test data
3. **Mock External Services**: Avoid dependencies on external APIs
4. **Performance Monitoring**: Track resource usage
5. **Security First**: Test all security measures
6. **Documentation**: Keep tests well-documented
7. **Continuous Validation**: Run tests on every change

## Support

For test-related issues or questions:

1. Check this documentation first
2. Review test logs in `test-results/`
3. Enable debug mode for detailed output
4. Check CI/CD pipeline status
5. Consult team for complex issues

---

**Note**: This testing guide is maintained alongside the payment system code. Keep it updated when making changes to test procedures or adding new test categories.