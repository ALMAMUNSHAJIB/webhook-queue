// src/index.js
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const connectDB = require('./config/database');
const { connectRabbitMQ } = require('./config/rabbitmq');
const startWorker = require('./queues/worker');
const gracefulShutdown = require('./utils/gracefulShutdown');
const config = require('./config/index');
const logger = require('./utils/logger');
const  webhookLimiter  = require('./middlewares/rateLimiter');
const { handleWebhook } = require('./controllers/webhookController');

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use('/api/dlq', require('./routes/dlqRoutes'));

// Webhook Route
app.post('/webhook', webhookLimiter, handleWebhook);

// Health Check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'Webhook service is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

let server;

async function startServer() {
  try {
    await connectDB();
    await connectRabbitMQ();
    await startWorker();

    server = app.listen(config.port, () => {
      logger.info(`🚀 Server running on port ${config.port}`);
    });
  } catch (err) {
    logger.error('Failed to start server', err);
    process.exit(1);
  }
}

// Graceful Shutdown Listeners
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception:', err);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Rejection:', reason);
});

startServer();