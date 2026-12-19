const mongoose = require('mongoose');
const { ENVIRONMENTS, INCIDENT_PRIORITY, ROLES } = require('../utils/constants');

const escalationLevelSchema = new mongoose.Schema(
  {
    level: {
      type: Number,
      required: true,
      min: 1,
      max: 5
    },
    delayMinutes: {
      type: Number,
      default: 0,
      min: 0,
      max: 1440
    },
    targetUserIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    targetRole: {
      type: String,
      enum: [...Object.values(ROLES), null],
      default: null
    }
  },
  { _id: false }
);

const escalationPolicySchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: ''
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      default: null
    },
    environment: {
      type: String,
      enum: [...Object.values(ENVIRONMENTS), null],
      default: null
    },
    priorities: {
      type: [String],
      enum: Object.values(INCIDENT_PRIORITY),
      default: [INCIDENT_PRIORITY.P1, INCIDENT_PRIORITY.P2]
    },
    ackTimeoutMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 1440,
      default: 15
    },
    levels: {
      type: [escalationLevelSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one escalation level is required'
      }
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

escalationPolicySchema.index({ organizationId: 1, isActive: 1, serviceId: 1 });
escalationPolicySchema.index({ organizationId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('EscalationPolicy', escalationPolicySchema);
