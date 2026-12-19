const mongoose = require('mongoose');

const ingestIdempotencySchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true
    },
    sourceEventId: {
      type: String,
      required: true,
      trim: true
    },
    alertId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Alert',
      default: null
    },
    alertEventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AlertEvent',
      default: null
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null
    },
    status: {
      type: String,
      enum: ['PROCESSING', 'COMPLETED'],
      default: 'PROCESSING'
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 60 * 60 * 24 * 30 // 30 days retention
    }
  },
  {
    versionKey: false
  }
);

ingestIdempotencySchema.index(
  { organizationId: 1, serviceId: 1, sourceEventId: 1 },
  { unique: true }
);

module.exports = mongoose.model('IngestIdempotency', ingestIdempotencySchema);
