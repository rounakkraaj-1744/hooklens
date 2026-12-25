import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

export function managementAuth(apiKey: string | undefined, production: boolean): RequestHandler {

  return (_req, res, next) => {

    if (!apiKey) {
      if (production) {
        res.status(503).json({ error: { message: 'Management authentication is not configured' } });
        return;
      }
      next();
      return;
    }

    const supplied = _req.header('x-hooklens-api-key') ?? '';
    const expected = Buffer.from(apiKey),
      actual = Buffer.from(supplied);

    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      res.status(401).json({ error: { message: 'Management authentication required' } });
      return;
    }
    next();
  };
}