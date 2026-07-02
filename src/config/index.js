require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  env: process.env.NODE_ENV || 'development',
  
  mongodb: {
    uri: process.env.MONGODB_URI,
    // options: {
    //   useNewUrlParser: true,
    //   useUnifiedTopology: true,
    // }
  },

  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
    queues: {
      main: 'webhook.events',
      dlq: 'webhook.events.dlq'
    }
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    options: {
      retryStrategy: (times) => Math.min(times * 50, 2000),
    }
  },

  webhook: {
    secret: process.env.WEBHOOK_SECRET,
    timeout: 30000, 
  }
};