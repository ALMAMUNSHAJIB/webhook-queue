const amqp = require('amqplib');
const config = require('./index');
const logger = require('../utils/logger');

let channel = null;
let connection = null;
let isConnecting = false;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;

const connectRabbitMQ = async () => {
  if (channel) return channel;
  if (isConnecting) return new Promise(resolve => setTimeout(() => resolve(connectRabbitMQ()), 100));

  isConnecting = true;
  try {
    logger.info('Connecting to RabbitMQ...');

    connection = await amqp.connect(config.rabbitmq.url, {
      heartbeat: 60,
      timeout: 30000
    });

    channel = await connection.createConfirmChannel();

    // Setup exchanges/queues (idempotent)
    await channel.assertExchange('dlx', 'direct', { durable: true });

    await channel.assertQueue(config.rabbitmq.queues.main, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'dlx',
        'x-dead-letter-routing-key': 'failed',
        'x-message-ttl': 86400000,     // 24 hours
        'x-max-length': 200000
      }
    });

    await channel.assertQueue(config.rabbitmq.queues.dlq, {
      durable: true,
      arguments: { 'x-max-length': 100000, 'x-overflow': 'reject-publish' }
    });

    await channel.bindQueue(config.rabbitmq.queues.dlq, 'dlx', 'failed');

    channel.prefetch(32);

    // Better event handling
    connection.on('close', () => {
      logger.warn('RabbitMQ connection closed. Reconnecting...');
      channel = null;
      attemptReconnect();
    });

    connection.on('error', (err) => logger.error('RabbitMQ connection error:', err));
    connection.on('blocked', () => logger.warn('RabbitMQ connection blocked'));
    connection.on('unblocked', () => logger.info('RabbitMQ connection unblocked'));

    channel.on('close', () => logger.warn('RabbitMQ channel closed'));
    channel.on('error', (err) => logger.error('RabbitMQ channel error:', err));

    logger.info(' RabbitMQ Connected Successfully with ConfirmChannel');
    reconnectAttempts = 0;
    return channel;
  } catch (error) {
    logger.error('RabbitMQ Connection Failed:', error);
    channel = null;
    connection = null;
    attemptReconnect();
    throw error;
  } finally {
    isConnecting = false;
  }
};

const attemptReconnect = () => {
  if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    logger.error('Max reconnection attempts reached. Giving up.');
    return;
  }
  reconnectAttempts++;
  const delay = Math.min(5000 * Math.pow(1.5, reconnectAttempts), 60000);
  setTimeout(connectRabbitMQ, delay);
};

const getChannel = () => channel;

const closeConnection = async () => {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
    logger.info('RabbitMQ connection closed gracefully');
  } catch (err) {
    logger.error('Error closing RabbitMQ:', err);
  } finally {
    channel = null;
    connection = null;
  }
};

module.exports = { connectRabbitMQ, getChannel, closeConnection };