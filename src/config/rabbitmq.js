const amqp = require('amqplib');
const config = require('./index');
const logger = require('../utils/logger');

let channel;

const connectRabbitMQ = async () => {
  const connection = await amqp.connect(config.rabbitmq.url);
  
  channel = await connection.createChannel();

  // Dead Letter Exchange
  await channel.assertExchange('dlx', 'direct', { durable: true });

  // Main Queue with DLQ configuration
  await channel.assertQueue(config.rabbitmq.queues.main, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': 'dlx',
      'x-dead-letter-routing-key': 'failed',
      'x-message-ttl': 86400000   // 24 hours optional
    }
  });

  // DLQ Queue
  await channel.assertQueue(config.rabbitmq.queues.dlq, {
    durable: true,
    arguments: {
      'x-max-length': 10000,        
      'x-overflow': 'reject-publish'
    }
  });

  // Bind DLQ
  await channel.bindQueue(
    config.rabbitmq.queues.dlq, 
    'dlx', 
    'failed'
  );

  logger.info('✅ RabbitMQ + DLQ Setup Complete');
  return channel;
};

module.exports = { connectRabbitMQ, getChannel: () => channel };