const mongoose = require('mongoose');
const {
  ENVIRONMENTS,
  SEVERITY,
  INCIDENT_PRIORITY,
  INCIDENT_STATUS
} = require('../utils/constants');

const incidentSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    incidentNumber: {
      type: String,
      required: true,
      trim: true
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
    severity: {
      type: String,
      enum: Object.values(SEVERITY),
      required: true
    },
    priority: {
      type: String,
      enum: Object.values(INCIDENT_PRIORITY),
      required: true
    },
    priorityReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500
    },
    status: {
      type: String,
      enum: Object.values(INCIDENT_STATUS),
      default: INCIDENT_STATUS.OPEN
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    assignedAt: {
      type: Date,
      default: null
    },
    acknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    acknowledgedAt: {
      type: Date,
      default: null
    },
    inProgressBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    inProgressAt: {
      type: Date,
      default: null
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: ''
    },
    alertCount: {
      type: Number,
      default: 1,
      min: 1
    },
    totalAlertOccurrences: {
      type: Number,
      default: 1,
      min: 1
    },
    lastActivityAt: {
      type: Date,
      default: Date.now
    },
    correlationWindowExpiresAt: {
      type: Date,
      required: true
    },
    isCorrelating: {
      type: Boolean,
      default: true
    },
    escalationPolicyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EscalationPolicy',
      default: null
    },
    escalationLevel: {
      type: Number,
      default: 0,
      min: 0
    },
    lastEscalatedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

incidentSchema.index({ organizationId: 1, incidentNumber: 1 }, { unique: true });
incidentSchema.index(
  { organizationId: 1, serviceId: 1, environment: 1, isCorrelating: 1 },
  {
    unique: true,
    partialFilterExpression: { isCorrelating: true }
  }
);
incidentSchema.index({ organizationId: 1, status: 1, priority: 1, createdAt: -1 });
incidentSchema.index({ organizationId: 1, assignedTo: 1, status: 1 });
incidentSchema.index({ organizationId: 1, createdAt: -1 });
incidentSchema.index({ status: 1, escalationLevel: 1, createdAt: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
