// src/config/redlock.js
const RedlockModule = require('redlock');
const Redlock = RedlockModule.default || RedlockModule;

const redisClient = require('./redis');
const logger = require('../utils/logger');

const redlock = new Redlock(
  [redisClient],
  {
    driftFactor: 0.01,
    retryCount: 5,
    retryDelay: 200,
    retryJitter: 200,
    automaticExtensionThreshold: 5000,
  }
);

// Better Error Handling
redlock.on('error', (err) => {
  if (err.name === 'ResourceLockedError' || err.name === 'LockError') {
    logger.warn(`Redlock contention: ${err.message}`);
    return;
  }
  logger.error('Redlock Critical Error:', err);
});

// Redis Client Error
if (redisClient.on) {
  redisClient.on('error', (err) => {
    logger.error('Redis Client Error (Redlock):', err);
  });
}

// Graceful Shutdown
const shutdown = async () => {
  try {
    if (typeof redlock.disconnect === 'function') {
      await redlock.disconnect();
      logger.info('✅ Redlock disconnected gracefully');
    } else if (typeof redlock.quit === 'function') {
      await redlock.quit();
      logger.info('✅ Redlock quit gracefully');
    }
  } catch (e) {
    logger.warn('Error while shutting down Redlock', e);
  }
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

module.exports = redlock;