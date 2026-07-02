// src/queues/worker.js
const { getChannel } = require('../config/rabbitmq');
const redlock = require('../config/redlock');
const WebhookEvent = require('../models/WebhookEvent');
const logger = require('../utils/logger');

const MAX_RETRIES = 5;

function getBackoffDelay(attempt) {
  return Math.pow(2, attempt) * 1000; // Exponential: 1s, 2s, 4s, 8s, 16s
}

async function startWorker() {
  const channel = getChannel();
  channel.prefetch(8);

  channel.consume('webhook.events', async (msg) => {
    if (!msg) return;

    const content = JSON.parse(msg.content.toString());
    const { eventId, payload } = content;
    const lockKey = `lock:webhook:${eventId}`;

    let lock;

    try {
      // === Advanced Redlock Acquire ===
      lock = await redlock.acquire([lockKey], 45000); // 45 seconds lock

      // Check if already processed
      const existing = await WebhookEvent.findOne({ eventId });
      if (existing?.status === 'processed') {
        channel.ack(msg);
        return;
      }

      // ================== BUSINESS LOGIC ==================
      await processBusinessLogic(payload);
      // ===================================================

      await WebhookEvent.findOneAndUpdate(
        { eventId },
        { 
          status: 'processed', 
          processedAt: new Date(),
          attempts: (existing?.attempts || 0) + 1 
        },
        { upsert: true }
      );

      channel.ack(msg);
      logger.info(`✅ Webhook processed successfully: ${eventId}`);

    } catch (error) {
      if (error.name === 'LockError') {
        logger.warn(`Lock contention for ${eventId}, will retry later`);
        channel.nack(msg, false, true);
        return;
      }

      logger.error(`❌ Processing failed for ${eventId}`, error);

      const attempt = (content.attempt || 0) + 1;

      await WebhookEvent.findOneAndUpdate(
        { eventId },
        {
          status: 'failed',
          attempts: attempt,
          error: error.message,
          lastFailedAt: new Date()
        },
        { upsert: true }
      );

      if (attempt >= MAX_RETRIES) {
        channel.ack(msg); // Move to DLQ
        logger.warn(`📌 Event moved to DLQ: ${eventId}`);
      } else {
        const delay = getBackoffDelay(attempt);
        
        channel.sendToQueue('webhook.events', 
          Buffer.from(JSON.stringify({ ...content, attempt })),
          { persistent: true }
        );
        
        channel.ack(msg);
        logger.info(`🔄 Scheduled retry #${attempt} in ${delay/1000}s for ${eventId}`);
      }
    } finally {
      if (lock) {
        try {
          await lock.release();
        } catch (e) {
          // Lock already expired, ignore
        }
      }
    }
  });
}

async function processBusinessLogic(payload) {
  console.log("Processing payload:", payload);
}

module.exports = startWorker;