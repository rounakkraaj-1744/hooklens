import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  void _next;
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { message: error.message } });
    return;
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.too.large'
  ) {
    res.status(413).json({ error: { message: 'Request body exceeds the configured limit' } });
    return;
  }

  if (error instanceof Error && error.name === 'ZodError') {
    res.status(400).json({
      error: {
        message: 'Invalid request',
        details: 'issues' in error ? error.issues : undefined,
      },
    });
    return;
  }

  console.error('Unhandled request error', error);

  res.status(500).json({ error: { message: 'Internal server error' } });
};