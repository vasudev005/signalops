const mongoose = require('mongoose');
const { ENVIRONMENTS, SEVERITY, ALERT_STATUS } = require('../utils/constants');

const alertSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true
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
    source: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    alertType: {
      type: String,
      trim: true,
      maxlength: 120,
      default: ''
    },
    severity: {
      type: String,
      enum: Object.values(SEVERITY),
      required: true
    },
    fingerprint: {
      type: String,
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: Object.values(ALERT_STATUS),
      default: ALERT_STATUS.ACTIVE
    },
    occurrenceCount: {
      type: Number,
      default: 1,
      min: 1
    },
    firstSeenAt: {
      type: Date,
      required: true
    },
    lastSeenAt: {
      type: Date,
      required: true
    },
    latestOccurredAt: {
      type: Date,
      required: true
    },
    latestSourceEventId: {
      type: String,
      default: null
    },
    dedupWindowExpiresAt: {
      type: Date,
      required: true
    },
    isOpenForDedup: {
      type: Boolean,
      default: true
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      default: null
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

alertSchema.index(
  { organizationId: 1, serviceId: 1, fingerprint: 1, isOpenForDedup: 1 },
  {
    unique: true,
    partialFilterExpression: { isOpenForDedup: true }
  }
);
alertSchema.index({ organizationId: 1, createdAt: -1 });
alertSchema.index({ organizationId: 1, lastSeenAt: -1 });
alertSchema.index({ organizationId: 1, serviceId: 1, lastSeenAt: -1 });
alertSchema.index({ organizationId: 1, status: 1, severity: 1 });
alertSchema.index({ organizationId: 1, incidentId: 1 });

module.exports = mongoose.model('Alert', alertSchema);
