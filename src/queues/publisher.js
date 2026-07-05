// src/queues/publisher.js

const { getChannel } = require("../config/rabbitmq");
const WebhookEvent = require("../models/WebhookEvent");
const redlock = require("../config/redlock");
const logger = require("../utils/logger");

const QUEUE = "webhook.events";

async function publishWebhook(eventId, payload, metadata = {}) {
  let lock;

  // আলাদা lock key
  const lockKey = `lock:publish:${eventId}`;

  try {
    // ==============================
    // Acquire Lock
    // ==============================
    lock = await redlock.acquire([lockKey], 60000);

    logger.info(`🔒 Publish Lock Acquired: ${eventId}`);

    const channel = getChannel();

    if (!channel) {
      throw new Error("RabbitMQ channel not available");
    }

    const message = {
      eventId,
      payload,
      timestamp: new Date().toISOString(),
      source: metadata.source || "unknown",
      ...metadata,
    };

    // ==============================
    // Save / Update Event
    // ==============================
    await WebhookEvent.findOneAndUpdate(
      { eventId },
      {
        eventId,
        payload,
        source: metadata.source || "unknown",
        status: "pending",
        createdAt: new Date(),
      },
      {
        upsert: true,
        new: true,
      }
    );

    // ==============================
    // Publish RabbitMQ
    // ==============================
    await new Promise((resolve, reject) => {
      channel.sendToQueue(
        QUEUE,
        Buffer.from(JSON.stringify(message)),
        {
          persistent: true,
        },
        (err) => {
          if (err) {
            return reject(err);
          }

          resolve();
        }
      );
    });

    logger.info(`📤 Published successfully: ${eventId}`);

    return {
      success: true,
      eventId,
    };
  } catch (error) {
    // ==========================================
    // Lock already acquired by another request
    // ==========================================
    if (
      error.name === "ExecutionError" ||
      error.name === "LockError" ||
      error.name === "ResourceLockedError"
    ) {
      logger.warn(`⚠️ Publish skipped (Lock Busy): ${eventId}`);

      return {
        success: false,
        skipped: true,
        reason: "LOCK_BUSY",
      };
    }

    logger.error(`❌ Publish failed: ${eventId}`, error);

    throw error;
  } finally {
    if (lock) {
      try {
        await lock.release();
        logger.info(`🔓 Publish Lock Released: ${eventId}`);
      } catch (err) {
        logger.warn(`⚠️ Failed to release publish lock: ${eventId}`);
      }
    }
  }
}

module.exports = {
  publishWebhook,
};