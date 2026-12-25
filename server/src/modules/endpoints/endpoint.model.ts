import { Schema, model } from 'mongoose';

const endpointSchema = new Schema({
    projectId: { 
      type: Schema.Types.ObjectId, 
      ref: 'Project', 
      required: true, 
      index: true 
    },

    name: { 
      type: String, 
      required: true, 
      trim: true, 
      maxlength: 100 
    },

    endpointId: { 
      type: String, 
      required: true, 
      unique: true, 
      index: true 
    },

    secretHash: { 
      type: String, 
      required: true, 
      select: false 
    },

    destinationUrl: { 
      type: String, 
      default: null 
    },

    isEnabled: { 
      type: Boolean, 
      default: true 
    },
  },
  { timestamps: true },
);

export const Endpoint = model('Endpoint', endpointSchema);