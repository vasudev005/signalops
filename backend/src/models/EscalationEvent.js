const mongoose = require('mongoose');

const escalationEventSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: true,
      index: true
    },
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EscalationPolicy',
      required: true
    },
    level: {
      type: Number,
      required: true,
      min: 1
    },
    notifiedUserIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500
    },
    triggeredAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

// Guarantees duplicate escalation cannot occur for the same incident and level
escalationEventSchema.index({ incidentId: 1, level: 1 }, { unique: true });
escalationEventSchema.index({ organizationId: 1, triggeredAt: -1 });

module.exports = mongoose.model('EscalationEvent', escalationEventSchema);
