const Redis = require('ioredis');
const config = require('./index');
const logger = require('../utils/logger');

const redisClient = new Redis(config.redis.url, config.redis.options);

redisClient.on('connect', () => logger.info('Redis Connected'));
redisClient.on('error', (err) => logger.error('Redis Error:', err));

module.exports = redisClient;