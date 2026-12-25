import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { managementAuth } from './middleware/management-auth.js';
import { withProjectWrite, finishProjectDeletion } from './modules/projects/write-lease.js';
import { request as undiciRequest } from 'undici';
import type { Request, Response, NextFunction } from 'express';
import { Project } from './modules/projects/project.model.js';
import { Endpoint } from './modules/endpoints/endpoint.model.js';
import { Event } from './modules/events/event.model.js';
import { Attempt } from './modules/attempts/attempt.model.js';
import { env } from './config/env.js';
import { errorHandler, HttpError } from './middleware/errors.js';
import { validateDestination, pinnedAgent } from './services/destination.js';
import { parse, idParams, endpointParams, eventParams, attemptParams, projectCreate, projectPatch, endpointCreate, endpointPatch, eventQuery } from './modules/validation.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN }));
app.get('/api/health', (_req: Request, res: Response) => res.json({ data: { status: 'ok' } }));

const openapi = {
  openapi: '3.0.3',
  info: { title: 'HookLens API', version: '0.1.0' },
  servers: [{ url: 'http://localhost:4000' }],
  paths: {
    '/api/health': {
      get: { summary: 'Health check', responses: { '200': { description: 'Healthy' } } },
    },
    '/api/projects': { get: { summary: 'List projects' }, post: { summary: 'Create project' } },
    '/api/events': { get: { summary: 'Search and paginate events' } },
    '/api/events/{eventId}/replay': { post: { summary: 'Replay event to endpoint destination' } },
  },
};

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/api/webhooks/incoming/:endpointId/:endpointSecret',
  express.raw({ type: () => true, limit: env.REQUEST_BODY_LIMIT }),
  
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].includes(req.method))
        throw new HttpError(405, 'HTTP method is not supported');

      const endpoint = await Endpoint.findOne({ endpointId: req.params.endpointId }).select(
        '+secretHash',
      );

      if (!endpoint) 
        throw new HttpError(404, 'Endpoint not found');

      const endpointSecret = req.params.endpointSecret;

      if (!endpointSecret) 
        throw new HttpError(401, 'Invalid endpoint secret');

      const hash = createHash('sha256').update(endpointSecret).digest();
      const saved = Buffer.from(endpoint.secretHash, 'hex');

      if (hash.length !== saved.length || !timingSafeEqual(hash, saved))
        throw new HttpError(401, 'Invalid endpoint secret');

      if (!endpoint.isEnabled) 
        throw new HttpError(410, 'Endpoint is disabled');

      const eventId = await withProjectWrite(String(endpoint.projectId), async (session) => {
        const headers = redactHeaders(req.headers);
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const [event] = await Event.create(
          [
            {
              projectId: endpoint.projectId,
              endpointId: endpoint._id,
              method: req.method,
              headers,
              query: req.query ?? {},
              rawBody: body,
              contentType: req.header('content-type') || '',
              payloadSize: body.length,
              receivedAt: new Date(),
              deliveryStatus: endpoint.destinationUrl ? 'pending' : 'not_configured',
            },
          ],
          { session },
        );
        return event!.id;
      });
      res.status(202).json({ data: { eventId, received: true } });
    } catch (e) {
      next(e);
    }
  },
);

app.use('/api/health', (_req, res, next) => next());

app.use('/api/docs', (_req, res, next) => next());

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/docs') || req.path.startsWith('/webhooks/incoming/')) {
    next();
    return;
  }

  managementAuth(env.MANAGEMENT_API_KEY, Boolean(env.MANAGEMENT_API_KEY))(req, res, next);
});

app.use(express.json({ limit: '100kb' }));
function sensitiveHeader(name: string): boolean {
  return /(?:authorization|cookie|token|secret|signature|api[-_]?key|password|credential|session)/i.test(
    name,
  );
}

function redactHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k, sensitiveHeader(k) ? '[REDACTED]' : v]),
  );
}

app.post('/api/projects', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = parse(projectCreate, req.body);
    const project = await Project.create(input);
    res.status(201).json({ data: project });
  } catch (e) {
    next(e);
  }
});

app.get('/api/projects', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({ data: await Project.find({ status: 'active' }).sort({ createdAt: -1 }) });
  }
  catch (e) {
    next(e);
  }
});

app.get('/api/projects/:projectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = parse(idParams, req.params);
    const p = await Project.findOne({ _id: projectId, status: 'active' });
    if (!p) throw new HttpError(404, 'Project not found');
    res.json({ data: p });
  } catch (e) {
    next(e);
  }
});

app.patch('/api/projects/:projectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = parse(idParams, req.params);
    const input = parse(projectPatch, req.body);
    const p = await Project.findByIdAndUpdate(
      projectId,
      { $set: input },
      { new: true, runValidators: true },
    );

    if (!p) 
      throw new HttpError(404, 'Project not found');

    res.json({ data: p });
  } catch (e) {
    next(e);
  }
});

app.delete('/api/projects/:projectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = parse(idParams, req.params);

    if (!(await Project.exists({ _id: projectId }))) 
      throw new HttpError(404, 'Project not found');

    await finishProjectDeletion(projectId);

    res.json({ data: { deleted: !(await Project.exists({ _id: projectId })) } });
  } catch (e) {
    next(e);
  }
});

app.post('/api/projects/:projectId/endpoints',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { projectId } = parse(idParams, req.params);
      const input = parse(endpointCreate, req.body);
      const secret = randomBytes(32).toString('base64url'),

      endpointId = randomBytes(12).toString('hex');

      let destinationUrl: string | null = null;

      if (input.destinationUrl) {
        await validateDestination(input.destinationUrl);
        destinationUrl = input.destinationUrl;
      }

      const endpoint = await withProjectWrite(projectId, async (session) => {
        const [created] = await Endpoint.create(
          [
            {
              projectId,
              name: input.name || 'Webhook endpoint',
              endpointId,
              secretHash: createHash('sha256').update(secret).digest('hex'),
              destinationUrl,
              isEnabled: true,
            },
          ],
          { session },
        );
        return created!;
      });

      res.status(201).json({
        data: {
          id: endpoint.id,
          name: endpoint.name,
          endpointId,
          secret,
          url: `${env.PUBLIC_API_URL}/api/webhooks/incoming/${endpointId}/${secret}`,
          destinationUrl,
          isEnabled: true,
          projectId,
        },
      });
    } catch (e) {
      next(e);
    }
  },
);

app.get('/api/projects/:projectId/endpoints',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { projectId } = parse(idParams, req.params);
      res.json({
        data: await Endpoint.find({ projectId }).select('-secretHash').sort({ createdAt: -1 }),
      });
    } catch (e) {
      next(e);
    }
  },
);

app.get('/api/endpoints/:endpointId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { endpointId } = parse(endpointParams, req.params);
    const e = await Endpoint.findById(endpointId).select('-secretHash');

    if (!e) 
      throw new HttpError(404, 'Endpoint not found');

    res.json({ data: e });
  } catch (e) {
    next(e);
  }
});

app.patch('/api/endpoints/:endpointId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { endpointId } = parse(endpointParams, req.params);
    const input = parse(endpointPatch, req.body);

    if (input.destinationUrl) 
      await validateDestination(input.destinationUrl);

    const e = await Endpoint.findByIdAndUpdate(
      endpointId,
      { $set: { ...input, ...(input.destinationUrl === '' ? { destinationUrl: null } : {}) } },
      { new: true, runValidators: true },
    ).select('-secretHash');

    if (!e) 
      throw new HttpError(404, 'Endpoint not found');

    res.json({ data: e });
  } catch (e) {
    next(e);
  }
});

app.delete('/api/endpoints/:endpointId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { endpointId } = parse(endpointParams, req.params);
      const e = await Endpoint.findByIdAndDelete(endpointId);

      if (!e) 
        throw new HttpError(404, 'Endpoint not found');

      res.json({ data: { deleted: true } });
    } catch (e) {
      next(e);
    }
  },
);

app.get('/api/events', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = parse(eventQuery, req.query),
      filter: Record<string, unknown> = {};
    if (q.endpointId) 
      filter.endpointId = q.endpointId;

    if (q.method) 
      filter.method = q.method;

    if (q.status) 
      filter.deliveryStatus = q.status;

    if (q.projectId) 
      filter.projectId = q.projectId;

    if (q.from || q.to)
      filter.receivedAt = { $gte: q.from ?? new Date(0), $lte: q.to ?? new Date() };

    if (q.search) {
      filter.$or = [
        { _id: /^[a-f\d]{24}$/i.test(q.search) ? q.search : undefined },
        { contentType: { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      ].filter((x) => Object.values(x).some((v) => v !== undefined));
    }

    const sort = q.sort === 'oldest' ? 1 : -1;

    const [items, total] = await Promise.all([
      Event.find(filter).sort({ receivedAt: sort, _id: sort }).skip((q.page - 1) * q.limit).limit(q.limit).populate('endpointId', 'name endpointId'),
      Event.countDocuments(filter),
    ]);

    res.json({
      data: items,
      meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
    });
  } catch (e) {
    next(e);
  }
});

app.get('/api/endpoints/:endpointId/events',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { endpointId } = parse(endpointParams, req.params);
      const q = parse(eventQuery, { ...req.query, endpointId });
      const filter = { endpointId };
      const sort = q.sort === 'oldest' ? 1 : -1;
      const [items, total] = await Promise.all([
        Event.find(filter).sort({ receivedAt: sort, _id: sort }).skip((q.page - 1) * q.limit).limit(q.limit),
        Event.countDocuments(filter),
      ]);
      res.json({
        data: items,
        meta: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
      });
    } catch (e) {
      next(e);
    }
  },
);

app.get('/api/events/:eventId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId } = parse(eventParams, req.params);
    const event = await Event.findById(eventId).populate(
      'endpointId',
      'name endpointId destinationUrl',
    );

    if (!event) 
      throw new HttpError(404, 'Event not found');

    res.json({ data: event });

  } catch (e) {
    next(e);
  }
});

app.get('/api/events/:eventId/attempts',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { eventId } = parse(eventParams, req.params);
      res.json({
        data: await Attempt.find({ eventId }).select('-requestHeaders').sort({ attemptNumber: 1 }),
      });
    } catch (e) {
      next(e);
    }
  },
);

app.get('/api/attempts/:attemptId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { attemptId } = parse(attemptParams, req.params);
    const a = await Attempt.findById(attemptId).select('-requestHeaders');

    if (!a) 
      throw new HttpError(404, 'Attempt not found');

    res.json({ data: a });
  } catch (e) {
    next(e);
  }
});

const blockedOutboundHeaders = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'upgrade',
  'authorization',
  'cookie',
  'set-cookie',
]);

function outboundHeaders(input: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(input).filter(
      ([name]) =>
        !blockedOutboundHeaders.has(name.toLowerCase()) &&
        !/(auth|token|secret|signature|api[-_]?key|password|credential|session|private[-_]?key)/i.test(
          name,
        ),
    ),
  );
}

function filteredResponseHeaders(input: Record<string, string | string[] | undefined>): Record<string, string> {
  const allowed = new Set([
    'content-type',
    'content-length',
    'date',
    'server',
    'retry-after',
    'etag',
    'last-modified',
    'location',
  ]);

  return Object.fromEntries(
    Object.entries(input)
      .filter(([name, value]) => allowed.has(name.toLowerCase()) && typeof value === 'string')
      .map(([name, value]) => [name, value as string]),
  );
}

async function readBounded( response: import('undici').Dispatcher.ResponseData, maxBytes: number ): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const part of response.body) {
    const value = Buffer.isBuffer(part) ? part : Buffer.from(part);
    const remaining = maxBytes - size;

    if (remaining <= 0) 
      break;

    const chunk = value.length > remaining ? value.subarray(0, remaining) : value;
    chunks.push(chunk);

    size += chunk.length;

    if (size >= maxBytes) 
      break;
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

app.post('/api/events/:eventId/replay', async (req: Request, res: Response, next: NextFunction) => {
  let agent: ReturnType<typeof pinnedAgent> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { eventId } = parse(eventParams, req.params);
    const event = await Event.findById(eventId);
    if (!event) 
      throw new HttpError(404, 'Event not found');

    const endpoint = await Endpoint.findById(event.endpointId);

    if (!endpoint?.destinationUrl)
      throw new HttpError(400, 'Endpoint has no configured destination');
    
    const destination = await validateDestination(endpoint.destinationUrl);

    const counter = await Event.findByIdAndUpdate(
      event._id,
      { $inc: { replayCounter: 1 } },
      { new: true },
    );

    if (!counter) 
      throw new HttpError(404, 'Event not found');

    const startedAt = new Date(),
      attemptNumber = counter.replayCounter,
      headers = outboundHeaders(event.headers as Record<string, string>);

    let attempt = await Attempt.create({
      eventId: event._id,
      attemptNumber,
      destinationUrl: destination.url.toString(),
      requestMethod: event.method,
      requestHeaders: headers,
      status: 'pending',
      startedAt,
    });

    try {
      agent = pinnedAgent(destination);
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), env.REPLAY_TIMEOUT_MS);
      const response = await undiciRequest(destination.url, {
        method: event.method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD',
        headers,
        body: ['GET', 'HEAD'].includes(event.method) ? undefined : Buffer.from(event.rawBody),
        maxRedirections: 0,
        dispatcher: agent,
        signal: controller.signal,
      });

      if (response.statusCode >= 300 && response.statusCode < 400)
        throw new Error('Redirect response rejected');

      const responseBody = await readBounded(response, 65536);

      attempt.status = response.statusCode >= 200 && response.statusCode < 300 ? 'success' : 'http_error';
      attempt.responseStatus = response.statusCode;
      attempt.responseHeaders = filteredResponseHeaders(response.headers);
      attempt.responseBody = responseBody;
      attempt.durationMs = Date.now() - startedAt.getTime();
      attempt.completedAt = new Date();
      await attempt.save();
    } catch (error) {
      attempt.status = 'network_error';
      attempt.errorMessage = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError') ? 'Destination request timed out' : 'Delivery failed';
      attempt.durationMs = Date.now() - startedAt.getTime();
      attempt.completedAt = new Date();
      await attempt.save();
    }

    event.deliveryStatus = attempt.status === 'success' ? 'success' : 'failed';
    await event.save();
    res.status(201).json({ data: attempt });
  } 
  catch (error) {
    next(error);
  }
  finally {
    if (timer) 
      clearTimeout(timer);
    if (agent) 
      await agent.close().catch(() => undefined);
  }
});

app.get('/api/dashboard', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [projects, endpoints, events, success, failed, recent] = await Promise.all([
      Project.countDocuments(),
      Endpoint.countDocuments(),
      Event.countDocuments(),
      Event.countDocuments({ deliveryStatus: 'success' }),
      Event.countDocuments({ deliveryStatus: 'failed' }),
      Event.find().sort({ receivedAt: -1 }).limit(8).populate('endpointId', 'name endpointId'),
    ]);
    res.json({ data: { projects, endpoints, events, success, failed, recent } });
  } catch (e) {
    next(e);
  }
});

app.use((_req: Request, _res: Response, next: NextFunction) =>
  next(new HttpError(404, 'Route not found')),
);

app.use(errorHandler);
export default app;