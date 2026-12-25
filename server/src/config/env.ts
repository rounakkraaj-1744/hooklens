import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  REPLAY_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  MANAGEMENT_API_KEY: z.string().min(24).optional(),
  HOST: z.string().default('127.0.0.1'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  TEST_LOOPBACK_DESTINATIONS: z.enum(['true', 'false']).default('false'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/hooklens'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  REQUEST_BODY_LIMIT: z.string().default('1mb'),
});

export const env = schema.parse(process.env);

export const loopbackDestinationsAllowed =
  env.NODE_ENV === 'test' && env.TEST_LOOPBACK_DESTINATIONS === 'true';
