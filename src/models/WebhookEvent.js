// src/models/WebhookEvent.js
const mongoose = require('mongoose');

const webhookEventSchema = new mongoose.Schema({
  eventId: { type: String, unique: true, required: true },
  source: String,
  payload: Object,
  status: { type: String, enum: ['pending', 'processed', 'failed'], default: 'pending' },
  attempts: { type: Number, default: 0 },
  error: String,
  processedAt: Date
}, { timestamps: true });

module.exports = mongoose.model('WebhookEvent', webhookEventSchema);