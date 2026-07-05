// src/queues/worker.js
const { getChannel } = require('../config/rabbitmq');
const redlock = require('../config/redlock');
const WebhookEvent = require('../models/WebhookEvent');
const logger = require('../utils/logger');

const MAX_RETRIES = 5;
const QUEUE = 'webhook.events';

function getBackoffDelay(attempt) {
    return Math.min(Math.pow(2, attempt) * 1000, 60000); // max 60s
}

async function startWorker() {
    const channel = getChannel();
    if (!channel) {
        logger.error('RabbitMQ channel not available');
        return;
    }

    channel.prefetch(8);

    const { consumerTag } = await channel.consume(QUEUE, async (msg) => {
        if (!msg) return;

        let content = null;
        let lock = null;

        try {
            const raw = msg.content.toString().trim();
            if (!raw) {
                channel.ack(msg);
                return;
            }

            content = JSON.parse(raw);
            const { eventId, payload, attempt = 0 } = content;

            const lockKey = `lock:webhook:${eventId}`;

            // ================== REDLOCK ==================
            try {
                lock = await redlock.acquire([lockKey], 60000);
                logger.info(`🔒 Lock Acquired: ${eventId}`);
            } catch (error) {
                if (
                    error.name === "LockError" ||
                    error.name === "ResourceLockedError"
                ) {
                    logger.info(`🔒 Already processing: ${eventId}`);
                    channel.ack(msg);
                    return;
                }

                if (
                    error.name === "ExecutionError" &&
                    error.message.includes("quorum")
                ) {
                    logger.info(`🔒 Lock busy: ${eventId}`);
                    channel.ack(msg);
                    return;
                }

                throw error;
            }
            // ============================================

            // Idempotency Check
            const existing = await WebhookEvent.findOne({ eventId });
            if (existing?.status === 'processed') {
                logger.info(`⏭️ Already processed: ${eventId}`);
                channel.ack(msg);
                return;
            }

            // Business Logic
            await processBusinessLogic(payload);

            // Mark as success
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
            logger.info(`✅ Successfully processed: ${eventId}`);

        } catch (error) {
            await handleError(channel, msg, content, error);
        } finally {
            // ================== RELEASE LOCK ==================
            if (lock) {
                try {
                    await lock.release();
                    logger.info(`🔓 Lock Released: ${content?.eventId || 'unknown'}`);
                } catch (e) {
                    logger.warn(`Failed to release lock for ${content?.eventId}`);
                }
            }
            // =================================================
        }
    }, { noAck: false });

    logger.info(`🚀 Webhook Consumer Started (Tag: ${consumerTag})`);
}

async function handleError(channel, msg, content, error) {
    const eventId = content?.eventId || 'unknown';
    const attempt = (content?.attempt || 0) + 1;

    logger.error(`❌ Processing failed ${eventId} (Attempt ${attempt}/${MAX_RETRIES})`, error);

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
        channel.nack(msg, false, false); // Send to DLQ
        logger.warn(`📌 Max retries reached → DLQ: ${eventId}`);
    } else {
        const delay = getBackoffDelay(attempt);
        logger.info(`🔄 Retrying ${eventId} after ${delay}ms`);

        setTimeout(() => {
            channel.sendToQueue(QUEUE,
                Buffer.from(JSON.stringify({ ...content, attempt })),
                { persistent: true }
            );
        }, delay);

        channel.ack(msg);
    }
}

async function processBusinessLogic(payload) {
    console.log("🚀 Start Processing");

    await new Promise(resolve => setTimeout(resolve, 10000));

    console.log("✅ End Processing");
}

module.exports = startWorker;