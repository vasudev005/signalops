const mongoose = require('mongoose');
const { ENVIRONMENTS, SEVERITY } = require('../utils/constants');

const alertEventSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    alertId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Alert',
      required: true,
      index: true
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null
    },
    source: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    sourceEventId: {
      type: String,
      trim: true,
      maxlength: 200,
      default: undefined
    },
    severity: {
      type: String,
      enum: Object.values(SEVERITY),
      required: true
    },
    environment: {
      type: String,
      enum: Object.values(ENVIRONMENTS),
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250
    },
    description: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: ''
    },
    occurredAt: {
      type: Date,
      required: true
    },
    ingestedAt: {
      type: Date,
      default: Date.now
    },
    isDuplicate: {
      type: Boolean,
      default: false
    },
    fingerprint: {
      type: String,
      required: true
    },
    rawPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

alertEventSchema.index({ organizationId: 1, alertId: 1, ingestedAt: -1 });
alertEventSchema.index({ organizationId: 1, serviceId: 1, ingestedAt: -1 });
alertEventSchema.index(
  { organizationId: 1, serviceId: 1, sourceEventId: 1 },
  {
    unique: true,
    partialFilterExpression: { sourceEventId: { $type: 'string' } }
  }
);

module.exports = mongoose.model('AlertEvent', alertEventSchema);
