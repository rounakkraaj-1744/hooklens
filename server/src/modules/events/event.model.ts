import { Schema, model } from 'mongoose';

const eventSchema = new Schema(
  {
    projectId: { 
      type: Schema.Types.ObjectId, 
      ref: 'Project', 
      required: true 
    },

    endpointId: { 
      type: Schema.Types.ObjectId, 
      ref: 'Endpoint', 
      required: true 
    },

    method: { 
      type: String, 
      required: true, 
      index: true 
    },

    headers: { 
      type: Schema.Types.Mixed, 
      required: true 
    },

    query: { 
      type: Map, 
      of: Schema.Types.Mixed, 
      required: true, 
      default: () => new Map() 
    },

    rawBody: { 
      type: Buffer, 
      required: true 
    },

    contentType: { 
      type: String, 
      default: '' 
    },

    payloadSize: { 
      type: Number, 
      required: true 
    },

    receivedAt: { 
      type: Date, 
      required: true, 
      index: true 
    },

    replayCounter: { 
      type: Number, 
      default: 0 
    },

    deliveryStatus: {
      type: String,
      enum: ['not_configured', 'pending', 'success', 'failed'],
      default: 'not_configured',
      index: true,
    },
  },
  { timestamps: true },
);

eventSchema.index({ projectId: 1, receivedAt: -1 });
eventSchema.index({ endpointId: 1, receivedAt: -1 });

export const Event = model('Event', eventSchema);