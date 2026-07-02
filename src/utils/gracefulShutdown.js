// src/utils/gracefulShutdown.js
const mongoose = require('mongoose');
const { getChannel } = require('../config/rabbitmq');
const redlock = require('../config/redlock');
const logger = require('./logger');

let isShuttingDown = false;

const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`⚠️ ${signal} received. Starting graceful shutdown...`);

  try {
    const channel = getChannel();
    if (channel) {
      await channel.cancelAll();        
      logger.info('RabbitMQ consumer stopped');
    }
    logger.info('Waiting for ongoing tasks to complete...');
    await new Promise(resolve => setTimeout(resolve, 8000));

    if (channel) await channel.close();
    await mongoose.connection.close();
    await redlock.quit();

    logger.info('✅ All connections closed gracefully');
    process.exit(0);
  } catch (error) {
    logger.error('Graceful shutdown failed', error);
    process.exit(1);
  }
};

module.exports = gracefulShutdown;