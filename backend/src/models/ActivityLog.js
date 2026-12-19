const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    actorType: {
      type: String,
      enum: ['USER', 'SERVICE_API', 'SYSTEM'],
      required: true,
      default: 'USER'
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80
    },
    resourceType: {
      type: String,
      required: true,
      enum: [
        'AUTH',
        'ORGANIZATION',
        'USER',
        'SERVICE',
        'ALERT',
        'INCIDENT',
        'ESCALATION_POLICY',
        'ESCALATION'
      ]
    },
    resourceId: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true
    }
  },
  {
    versionKey: false
  }
);

activityLogSchema.index({ organizationId: 1, createdAt: -1 });
activityLogSchema.index({ organizationId: 1, resourceType: 1, resourceId: 1, createdAt: -1 });
activityLogSchema.index({ organizationId: 1, action: 1, createdAt: -1 });

function blockMutation() {
  throw new Error('ActivityLog entries are immutable and cannot be modified or deleted.');
}

activityLogSchema.pre('updateOne', blockMutation);
activityLogSchema.pre('updateMany', blockMutation);
activityLogSchema.pre('findOneAndUpdate', blockMutation);
activityLogSchema.pre('replaceOne', blockMutation);
activityLogSchema.pre('deleteOne', blockMutation);
activityLogSchema.pre('deleteMany', blockMutation);
activityLogSchema.pre('findOneAndDelete', blockMutation);

module.exports = mongoose.model('ActivityLog', activityLogSchema);
