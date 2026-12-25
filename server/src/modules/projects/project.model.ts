import { Schema, model } from 'mongoose';

const projectSchema = new Schema(
  {
    name: { 
      type: String, 
      required: true, 
      trim: true, 
      maxlength: 100 
    },

    description: { 
      type: String, 
      trim: true, 
      maxlength: 1000, 
      default: '' 
    },

    status: { 
      type: String, 
      enum: ['active', 'deleting'], 
      default: 'active', 
      index: true
    },

    writeLeases: { 
      type: Number, 
      default: 0
    },

    activeLeaseTokens: { 
      type: [String], 
      default: [] 
    },

    leaseUpdatedAt: Date,
    deleteStartedAt: Date,
  },
  { timestamps: true },
);

export const Project = model('Project', projectSchema);