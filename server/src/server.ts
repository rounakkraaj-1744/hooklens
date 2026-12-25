import mongoose from 'mongoose';
import app from './app.js';
import { env } from './config/env.js';

if (!['127.0.0.1', '::1', 'localhost'].includes(env.HOST) && !env.MANAGEMENT_API_KEY)
  throw new Error('MANAGEMENT_API_KEY is required when binding beyond loopback');

const server = await mongoose.connect(env.MONGODB_URI).then(() => {
    console.log('MongoDB connected');
    return app.listen(env.PORT, env.HOST, () =>
      console.log(`HookLens API listening on ${env.HOST}:${env.PORT}`),
    );
  }).catch((error) => {
    console.error('Startup failed', error);
    process.exit(1);
  });

const shutdown = async () => {
  server.close();
  await mongoose.disconnect();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);