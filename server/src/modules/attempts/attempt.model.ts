import { Schema, model } from 'mongoose';

const attemptSchema = new Schema(
  {
    eventId: { 
      type: Schema.Types.ObjectId, 
      ref: 'Event', 
      required: true, 
      index: true 
    },

    attemptNumber: { 
      type: Number, 
      required: true 
    },

    destinationUrl: { 
      type: String, 
      required: true 
    },

    requestMethod: { 
      type: String, 
      required: true 
    },

    requestHeaders: { 
      type: Schema.Types.Mixed 
    },

    responseStatus: Number,

    responseHeaders: Schema.Types.Mixed,

    responseBody: String,

    durationMs: Number,
   
    status: {
      type: String,
      enum: ['pending', 'success', 'http_error', 'network_error'],
      required: true,
    },

    errorMessage: String,

    startedAt: { 
      type: Date, 
      required: true 
    },

    completedAt: Date,
  },
  { timestamps: true },
);

attemptSchema.index({ eventId: 1, attemptNumber: 1 }, { unique: true });

export const Attempt = model('Attempt', attemptSchema);
