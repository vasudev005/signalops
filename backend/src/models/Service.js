const mongoose = require('mongoose');
const { ENVIRONMENTS, CRITICALITY, SERVICE_STATUS } = require('../utils/constants');

const serviceSchema = new mongoose.Schema(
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
    environment: {
      type: String,
      enum: Object.values(ENVIRONMENTS),
      required: true,
      default: ENVIRONMENTS.PRODUCTION
    },
    criticality: {
      type: String,
      enum: Object.values(CRITICALITY),
      required: true,
      default: CRITICALITY.MEDIUM
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    status: {
      type: String,
      enum: Object.values(SERVICE_STATUS),
      default: SERVICE_STATUS.ACTIVE
    },
    ingestKeyPrefix: {
      type: String,
      required: true
    },
    ingestKeyHash: {
      type: String,
      required: true,
      select: false
    },
    ingestKeyLastRotatedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

serviceSchema.index({ organizationId: 1, name: 1 }, { unique: true });
serviceSchema.index({ organizationId: 1, status: 1, environment: 1 });
serviceSchema.index({ organizationId: 1, ownerId: 1 });
serviceSchema.index({ ingestKeyHash: 1 }, { unique: true });

module.exports = mongoose.model('Service', serviceSchema);
