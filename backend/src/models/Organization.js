const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9-]+$/
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE'
    },
    settings: {
      deduplicationWindowMinutes: {
        type: Number,
        default: 15,
        min: 1,
        max: 1440
      },
      correlationWindowMinutes: {
        type: Number,
        default: 60,
        min: 1,
        max: 10080
      },
      defaultAckTimeoutMinutes: {
        type: Number,
        default: 15,
        min: 1,
        max: 1440
      }
    }
  },
  {
    timestamps: true
  }
);

organizationSchema.index({ status: 1 });

module.exports = mongoose.model('Organization', organizationSchema);
