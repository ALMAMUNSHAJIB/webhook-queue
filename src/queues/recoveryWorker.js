// queues/recoveryWorker.js
const { publishWebhook } = require('./publisher');
const WebhookEvent = require('../models/WebhookEvent');
const redlock = require('../config/redlock');
const logger = require('../utils/logger');

const RECOVERY_INTERVAL = 5 * 60 * 1000; // 5 minutes

async function recoverPendingWebhooks() {
  let lock = null;

  try {
    lock = await redlock.acquire(['lock:webhook:recovery'], 30000);

    logger.info('Starting pending webhook recovery...');

    const pendingEvents = await WebhookEvent.find({
      status: 'pending',
      createdAt: { $lt: new Date(Date.now() - 2 * 60 * 1000) }
    }).limit(30);

    if (pendingEvents.length === 0) return;

    let recovered = 0;

    for (const event of pendingEvents) {
      try {
        await publishWebhook(event.eventId, event.payload, {
          source: event.source,
          isRecovery: true
        });
        recovered++;
      } catch (err) {
        logger.error(`Recovery failed for ${event.eventId}`, err);
      }
    }

    logger.info(`Recovery done: ${recovered}/${pendingEvents.length} events republished`);

  } catch (error) {
    if (error.name === 'LockError') {
      logger.debug('Another instance is already running recovery');
      return;
    }
    logger.error('Recovery worker error:', error);
  } finally {
    if (lock) {
      try { await lock.release(); } catch (e) {}
    }
  }
}

function startRecoveryWorker() {
  logger.info('Recovery Worker Started');
  setTimeout(recoverPendingWebhooks, 15000);
  setInterval(recoverPendingWebhooks, RECOVERY_INTERVAL);
}

module.exports = { startRecoveryWorker };