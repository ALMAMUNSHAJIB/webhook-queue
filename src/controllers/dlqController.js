// src/controllers/dlqController.js
const { getChannel } = require('../config/rabbitmq');
const WebhookEvent = require('../models/WebhookEvent');
const logger = require('../utils/logger');

const getDLQ = async (req, res) => {
  try {
    const { page = 1, limit = 50, source } = req.query;

    const query = { status: 'failed' };
    if (source) query.source = source;

    const events = await WebhookEvent.find(query)
      .sort({ updatedAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit))
      .lean();

    const total = await WebhookEvent.countDocuments({ status: 'failed' });

    res.json({
      success: true,
      data: events,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    logger.error('Error fetching DLQ:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch DLQ events' });
  }
};

const reprocessFromDLQ = async (req, res) => {
  try {
    const { eventId } = req.body;

    if (!eventId) {
      return res.status(400).json({ success: false, error: 'eventId is required' });
    }

    const event = await WebhookEvent.findOne({ eventId, status: 'failed' });

    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found in DLQ' });
    }

    const channel = getChannel();
    if (!channel) {
      return res.status(500).json({ success: false, error: 'RabbitMQ channel not available' });
    }

    channel.sendToQueue('webhook.events', 
      Buffer.from(JSON.stringify({ 
        eventId: event.eventId, 
        payload: event.payload,
        attempt: 0,
        reprocessed: true,
        reprocessedAt: new Date().toISOString()
      })), 
      { persistent: true }
    );

    await WebhookEvent.updateOne(
      { eventId }, 
      { 
        status: 'pending', 
        attempts: 0,
        error: null,
        reprocessedAt: new Date()
      }
    );

    logger.info(`🔄 Reprocessed from DLQ: ${eventId}`);

    res.json({ 
      success: true, 
      message: `Event ${eventId} sent for reprocessing` 
    });

  } catch (error) {
    logger.error('Reprocess DLQ failed:', error);
    res.status(500).json({ success: false, error: 'Failed to reprocess event' });
  }
};

const reprocessAllDLQ = async (req, res) => {
  try {
    const events = await WebhookEvent.find({ status: 'failed' }).limit(100); // safety limit

    if (events.length === 0) {
      return res.json({ success: true, message: 'No failed events to reprocess' });
    }

    const channel = getChannel();
    let count = 0;

    for (const event of events) {
      channel.sendToQueue('webhook.events', 
        Buffer.from(JSON.stringify({ 
          eventId: event.eventId, 
          payload: event.payload,
          attempt: 0,
          reprocessed: true
        })), 
        { persistent: true }
      );
      count++;
    }

    await WebhookEvent.updateMany(
      { status: 'failed' }, 
      { status: 'pending', attempts: 0, error: null }
    );

    logger.info(`🔄 Reprocessed ${count} events from DLQ`);

    res.json({ 
      success: true, 
      message: `${count} events sent for reprocessing` 
    });

  } catch (error) {
    logger.error('Bulk reprocess failed:', error);
    res.status(500).json({ success: false, error: 'Bulk reprocess failed' });
  }
};

module.exports = { getDLQ, reprocessFromDLQ, reprocessAllDLQ };