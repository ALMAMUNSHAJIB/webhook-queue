const { publishWebhook } = require('../queues/publisher');
const { verifySignature } = require('../utils/signature');
const logger = require('../utils/logger');
const WebhookEvent = require('../models/WebhookEvent');

const handleWebhook = async (req, res) => {
  try {
    const eventId = req.body.eventId || req.body.id || `evt_${Date.now()}`;

    // const existing = await WebhookEvent.findOne({ eventId });
    // if (existing?.status === 'processed') {
    //   logger.info(`⏭️ Already processed, skipping: ${eventId}`);
    //   return res.status(200).json({ status: 'already_processed', eventId });
    // }


    const result = await publishWebhook(eventId, req.body, {
      source: req.headers['x-source'] || 'unknown'
    });

    res.status(202).json({ 
      status: 'accepted', 
      eventId 
    });

  } catch (err) {
    logger.error('Webhook handler error', err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = { handleWebhook };