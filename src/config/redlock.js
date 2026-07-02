// src/config/redlock.js
const RedlockModule = require('redlock');

// In 5.0.0-beta.2, the constructor is often found in 'default'
const Redlock = RedlockModule.default || RedlockModule;

const redisClient = require('./redis');
const logger = require('../utils/logger');

const redlock = new Redlock(
  [redisClient],
  {
    driftFactor: 0.01,
    retryCount: 10,
    retryDelay: 200,      
    retryJitter: 200,     
    automaticExtensionThreshold: 5000, 
  }
);

redlock.on('error', (err) => {
  logger.error('Redlock Error:', err);
});

process.on('SIGINT', async () => {
  // Use disconnect() for v5+, fallback to quit() if unavailable
  if (typeof redlock.disconnect === 'function') {
    await redlock.disconnect();
  } else if (typeof redlock.quit === 'function') {
    await redlock.quit();
  }
  process.exit(0);
});

module.exports = redlock;