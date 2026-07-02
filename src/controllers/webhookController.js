// src/controllers/webhookController.js
const amqp = require('amqplib');
const WebhookEvent = require('../models/WebhookEvent');
const { verifySignature } = require('../utils/signature');

let channel;

async function initRabbitMQ() {
  const connection = await amqp.connect(process.env.RABBITMQ_URL);
  channel = await connection.createChannel();
  await channel.assertQueue('webhook.events', { durable: true });
}

const handleWebhook = async (req, res) => {
  try {
    const signatureValid = verifySignature(req);
    if (!signatureValid) return res.status(401).json({ error: 'Invalid signature' });

    const eventId = req.body.id || `evt_${Date.now()}`;
    
    await WebhookEvent.findOneAndUpdate(
      { eventId },
      { $setOnInsert: { payload: req.body, source: req.headers['x-source'] } },
      { upsert: true }
    );

    channel.sendToQueue('webhook.events', Buffer.from(JSON.stringify({
      eventId,
      payload: req.body
    })), { persistent: true });

    res.status(202).json({ status: 'accepted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal error' });
  }
};

module.exports = { handleWebhook, initRabbitMQ };