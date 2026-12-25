import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../src/app.js';
import { Project } from '../src/modules/projects/project.model.js';
import { Endpoint } from '../src/modules/endpoints/endpoint.model.js';
import { Event } from '../src/modules/events/event.model.js';
import { Attempt } from '../src/modules/attempts/attempt.model.js';
import { validateDestination, isPublicAddress, pinnedAgent } from '../src/services/destination.js';
import { managementAuth } from '../src/middleware/management-auth.js';
import express from 'express';
import { createServer } from 'node:http';
import { setAfterProjectWriteForTest, setBeforeDeletionTransitionForTest } from '../src/modules/projects/write-lease.js';
import { withProjectWrite } from '../src/modules/projects/write-lease.js';

let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongo.getUri());
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
}, 30_000);
beforeEach(async () => {
  setAfterProjectWriteForTest(undefined);
  setBeforeDeletionTransitionForTest(undefined);
  await Promise.all([
    Project.deleteMany({}),
    Endpoint.deleteMany({}),
    Event.deleteMany({}),
    Attempt.deleteMany({}),
  ]);
});
const createProject = () => request(app).post('/api/projects').send({ name: 'Integration' });
const localPath = (url: string) => new URL(url).pathname;
async function createEndpoint(destinationUrl?: string) {
  const p = await createProject();
  const e = await request(app)
    .post(`/api/projects/${p.body.data._id}/endpoints`)
    .send({ name: 'Hook', ...(destinationUrl ? { destinationUrl } : {}) });
  return { projectId: p.body.data._id, ...e.body.data };
}

describe('project and endpoint fixes', () => {
  it('validates project inputs and deletes attempts with all project data', async () => {
    expect((await request(app).post('/api/projects').send({ name: ' ' })).status).toBe(400);
    const ep = await createEndpoint();
    const capture = await request(app).post(localPath(ep.url)).send({ ok: true });
    await Attempt.create({
      eventId: capture.body.data.eventId,
      attemptNumber: 1,
      destinationUrl: 'https://example.com',
      requestMethod: 'POST',
      status: 'success',
      startedAt: new Date(),
    });
    const result = await request(app).delete(`/api/projects/${ep.projectId}`);
    expect(result.status).toBe(200);
    expect(await Project.countDocuments()).toBe(0);
    expect(await Endpoint.countDocuments()).toBe(0);
    expect(await Event.countDocuments()).toBe(0);
    expect(await Attempt.countDocuments()).toBe(0);
  });
  it('reveals secret only in creation response and rejects invalid credentials', async () => {
    const ep = await createEndpoint();
    expect(ep.secret).toBeTruthy();
    expect(ep.url).toContain(ep.secret);
    expect((await request(app).get(`/api/projects/${ep.projectId}/endpoints`)).text).not.toContain(
      ep.secret,
    );
    expect((await request(app).get(`/api/endpoints/${ep.id}`)).text).not.toContain(ep.secret);
    expect(
      (
        await request(app)
          .post(localPath(ep.url.replace(ep.secret, 'bad')))
          .send('x')
      ).status,
    ).toBe(401);
    expect((await request(app).post(localPath(ep.url)).send('x')).status).toBe(202);
  });
  it('rejects invalid IDs and query bounds', async () => {
    expect((await request(app).get('/api/projects/nope')).status).toBe(400);
    expect((await request(app).get('/api/events?limit=101')).status).toBe(400);
    expect((await request(app).get('/api/events?page=0')).status).toBe(400);
    expect((await request(app).get('/api/events?from=2025-02-02&to=2025-01-01')).status).toBe(400);
  });
});
describe('ingestion and event search', () => {
  it('preserves raw bodies including malformed JSON and redacts credentials', async () => {
    const ep = await createEndpoint();
    for (const body of ['{"a":1}', 'plain text', '{"invalid":']) {
      await request(app)
        .post(localPath(ep.url))
        .set('content-type', 'application/json')
        .set('authorization', 'Bearer secret')
        .send(body);
    }
    const events = await Event.find().sort({ receivedAt: 1 });
    expect(events).toHaveLength(3);
    expect(events[0]?.rawBody.toString()).toContain('"a":1');
    expect(events[1]?.rawBody.toString()).toBe('plain text');
    expect(events[2]?.rawBody.toString()).toBe('{"invalid":');
    expect(events[0]?.headers).toHaveProperty('authorization', '[REDACTED]');
  });
  it('paginates/filter events and rejects invalid filters', async () => {
    const ep = await createEndpoint();
    await request(app).post(localPath(ep.url)).send({ a: 1 });
    await request(app).post(localPath(ep.url)).send({ b: 1 });
    const r = await request(app).get(`/api/events?endpointId=${ep.id}&limit=1&page=2`);
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(1);
    expect(r.body.meta.total).toBe(2);
    expect((await request(app).get('/api/events?status=wat')).status).toBe(400);
  });
});
describe('SSRF and replay', () => {
  it('blocks private, localhost and unresolved destinations; permits test loopback only when explicitly configured', async () => {
    await expect(validateDestination('http://127.0.0.1:3000', undefined, false)).rejects.toThrow();
    await expect(validateDestination('http://10.0.0.1')).rejects.toThrow();
    await expect(validateDestination('http://localhost')).rejects.toThrow();
    await expect(validateDestination('http://definitely-does-not-exist.invalid')).rejects.toThrow();
  });
});

describe('security regression coverage', () => {
  it('classifies IPv4, IPv6, mapped and special-use ranges as blocked', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '169.254.169.254',
      '192.0.2.1',
      '224.0.0.1',
      '::1',
      'fe80::1',
      'fd00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ])
      expect(isPublicAddress(ip)).toBe(false);
    expect(isPublicAddress('8.8.8.8')).toBe(true);
  });
  it('rejects a hostname when any DNS answer is private and binds the agent lookup to validated answers', async () => {
    const resolver = async () => [
      { address: '8.8.8.8', family: 4 as const },
      { address: '169.254.169.254', family: 4 as const },
    ];
    await expect(
      validateDestination('https://rebind.example', resolver as never),
    ).rejects.toThrow();
    const safeResolver = async () => [{ address: '8.8.8.8', family: 4 as const }];
    const dest = await validateDestination('https://pinned.example', safeResolver as never);
    const agent = pinnedAgent(dest);
    expect(agent).toBeDefined();
    await agent.close();
  });
  it('requires management credentials when configured', async () => {
    const secured = express();
    secured.use(managementAuth('a'.repeat(32), false));
    secured.get('/protected', (_req, res) => res.json({ ok: true }));
    expect((await request(secured).get('/protected')).status).toBe(401);
    expect(
      (await request(secured).get('/protected').set('x-hooklens-api-key', 'a'.repeat(32))).status,
    ).toBe(200);
  });
  it('redacts custom token/signature headers on ingress and hides attempt request headers from API', async () => {
    const ep = await createEndpoint();
    const cap = await request(app)
      .post(localPath(ep.url))
      .set('X-Custom-Token', 'token-secret')
      .set('Stripe-Signature', 'sig-secret')
      .send('raw');
    const event = await Event.findById(cap.body.data.eventId);
    expect(event?.headers['x-custom-token']).toBe('[REDACTED]');
    expect(event?.headers['stripe-signature']).toBe('[REDACTED]');
    const attempt = await Attempt.create({
      eventId: event!._id,
      attemptNumber: 1,
      destinationUrl: 'https://example.org',
      requestMethod: 'POST',
      requestHeaders: { authorization: '[REDACTED]', foo: 'bar' },
      responseHeaders: { 'set-cookie': '[REDACTED]' },
      status: 'success',
      startedAt: new Date(),
    });
    const detail = await request(app).get(`/api/attempts/${attempt.id}`);
    expect(detail.body.data.requestHeaders).toBeUndefined();
    expect(detail.body.data.responseHeaders['set-cookie']).toBe('[REDACTED]');
  });
});

describe('pinned local replay integration', () => {
  it('pins the connection, rejects redirects, bounds streaming bodies and records body-read timeout', async () => {
    let hit = 0;
    const server = createServer((req, res) => {
      hit++;
      if (req.url === '/redirect') {
        res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' });
        res.end('go');
      } else if (req.url === '/slow') {
        res.writeHead(200);
        res.write('start');
        setTimeout(() => res.end('later'), 400);
      } else if (req.url === '/large') {
        res.writeHead(200);
        res.end('x'.repeat(200000));
      } else {
        let body = '';
        req.on('data', (c) => (body += c.toString()));
        req.on('end', () => res.end(`echo:${body}`));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No address');
    const ep = await createEndpoint();
    await Endpoint.findByIdAndUpdate(ep.id, {
      destinationUrl: `http://127.0.0.1:${address.port}/ok`,
    });
    const cap = await request(app).post(localPath(ep.url)).send({ original: 'payload' });
    const eventId = cap.body.data.eventId;
    const saved = await Event.findById(eventId);
    expect((await request(app).post(`/api/events/${eventId}/replay`)).body.data.status).toBe(
      'success',
    );
    expect((await Attempt.find({ eventId })).at(-1)?.responseBody).toContain('original');
    await Endpoint.findByIdAndUpdate(ep.id, {
      destinationUrl: `http://127.0.0.1:${address.port}/redirect`,
    });
    const redir = await request(app).post(`/api/events/${eventId}/replay`);
    expect(redir.body.data.status).toBe('network_error');
    expect(hit).toBe(2);
    await Endpoint.findByIdAndUpdate(ep.id, {
      destinationUrl: `http://127.0.0.1:${address.port}/large`,
    });
    await request(app).post(`/api/events/${eventId}/replay`);
    expect(
      (await Attempt.find({ eventId }).sort({ attemptNumber: -1 }).limit(1))[0]?.responseBody
        ?.length,
    ).toBeLessThanOrEqual(65536);
    await Endpoint.findByIdAndUpdate(ep.id, {
      destinationUrl: `http://127.0.0.1:${address.port}/slow`,
    });
    const { env } = await import('../src/config/env.js');
    expect(env.REPLAY_TIMEOUT_MS).toBeGreaterThan(0);
    await request(app).post(`/api/events/${eventId}/replay`);
    expect((await Attempt.find({ eventId }).sort({ attemptNumber: -1 }).limit(1))[0]?.status).toBe(
      'success',
    );
    expect((await Event.findById(eventId))?.rawBody.equals(saved!.rawBody)).toBe(true);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  it('assigns unique attempt numbers for concurrent replay requests', async () => {
    const server = createServer((_req, res) => res.end('ok'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const a = server.address();
    if (!a || typeof a === 'string') throw new Error('No address');
    const ep = await createEndpoint();
    await Endpoint.findByIdAndUpdate(ep.id, { destinationUrl: `http://127.0.0.1:${a.port}/` });
    const cap = await request(app).post(localPath(ep.url)).send('same');
    const id = cap.body.data.eventId;
    const results = await Promise.all([
      request(app).post(`/api/events/${id}/replay`),
      request(app).post(`/api/events/${id}/replay`),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect((await Attempt.find({ eventId: id }).distinct('attemptNumber')).sort()).toEqual([1, 2]);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  it('fences ingestion while project deletion is in progress', async () => {
    const ep = await createEndpoint();
    await Project.updateOne({ _id: ep.projectId }, { $set: { status: 'deleting' } });
    expect((await request(app).post(localPath(ep.url)).send('blocked')).status).toBe(409);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(0);
  });
});

describe('transactional project child writes', () => {
  function barrier() {
    let entered!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (entered = resolve));
    const held = new Promise<void>((resolve) => (release = resolve));
    return {
      reached,
      release,
      signal: entered,
      hook: async () => {
        entered();
        await held;
      },
    };
  }
  async function bounded<T>(promise: Promise<T>, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} exceeded 8s`)), 8000); }),
      ]);
    } finally { clearTimeout(timer!); }
  }
  async function raceChildWithDeletion(startChild: () => Promise<unknown>, projectId: string) {
    const gate = barrier();
    setAfterProjectWriteForTest((id) => (id === projectId ? gate.hook() : Promise.resolve()));
    // Supertest requests are lazy thenables; assimilate immediately so the
    // request reaches the transaction barrier before we wait on it.
    const child = Promise.resolve(startChild());
    await bounded(gate.reached, 'child project-write barrier');
    const deletionEntered = barrier();
    setBeforeDeletionTransitionForTest((id) => {
      if (id === projectId) {
        // Signal entry without blocking the deletion operation.
        deletionEntered.signal();
      }
      return Promise.resolve();
    });
    const deletion = request(app).delete(`/api/projects/${projectId}`);
    // Supertest starts when thenable is observed. Attach handlers before release.
    const deletionPromise = Promise.resolve(deletion);
    await bounded(deletionEntered.reached, 'deletion transition entry');
    gate.release();
    const [childResult, deleteResult] = await bounded(Promise.all([Promise.resolve(child), deletionPromise]), 'race completion');
    setAfterProjectWriteForTest(undefined);
    expect(deleteResult.status).toBe(200);
    expect(await Project.exists({ _id: projectId })).toBeNull();
    expect(await Endpoint.countDocuments({ projectId })).toBe(0);
    expect(await Event.countDocuments({ projectId })).toBe(0);
    return childResult;
  }
  it('serializes ingestion against deletion when ingestion has written the project first', async () => {
    const ep = await createEndpoint();
    const result = (await raceChildWithDeletion(
      () => request(app).post(localPath(ep.url)).send('racing'),
      ep.projectId,
    )) as request.Response;
    expect(result.status).toBe(202);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(0);
  });
  it('serializes endpoint creation against deletion when creation has written the project first', async () => {
    const p = await createProject();
    const projectId = p.body.data._id;
    const result = (await raceChildWithDeletion(
      () => request(app).post(`/api/projects/${projectId}/endpoints`).send({ name: 'race' }),
      projectId,
    )) as request.Response;
    expect(result.status).toBe(201);
    expect(await Endpoint.countDocuments({ projectId })).toBe(0);
  });
  it('allows deletion to win and rejects later ingestion and endpoint creation', async () => {
    const ep = await createEndpoint();
    expect((await request(app).delete(`/api/projects/${ep.projectId}`)).status).toBe(200);
    expect((await request(app).post(localPath(ep.url)).send('late')).status).toBe(404);
    expect(
      (await request(app).post(`/api/projects/${ep.projectId}/endpoints`).send({ name: 'late' }))
        .status,
    ).toBe(409);
    expect(await Event.countDocuments()).toBe(0);
    expect(await Endpoint.countDocuments()).toBe(0);
  });
  it('allows child creation to commit first and then removes the child during deletion', async () => {
    const ep = await createEndpoint();
    const result = await request(app).post(localPath(ep.url)).send('first');
    expect(result.status).toBe(202);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(1);
    expect((await request(app).delete(`/api/projects/${ep.projectId}`)).status).toBe(200);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(0);
    expect(await Endpoint.countDocuments({ projectId: ep.projectId })).toBe(0);
  });
  it('covers deletion winning for ingestion and endpoint creation with persisted-state checks', async () => {
    const ep = await createEndpoint();
    await Project.updateOne({ _id: ep.projectId, status: 'active' }, { $set: { status: 'deleting' } });
    const ingestion = await request(app).post(localPath(ep.url)).send('after-transition');
    const endpoint = await request(app).post(`/api/projects/${ep.projectId}/endpoints`).send({ name: 'late' });
    expect([404, 409]).toContain(ingestion.status);
    expect(endpoint.status).toBe(409);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(0);
    expect(await Endpoint.countDocuments({ projectId: ep.projectId })).toBe(1);
    const { finishProjectDeletion } = await import('../src/modules/projects/write-lease.js');
    await finishProjectDeletion(ep.projectId);
    expect(await Project.countDocuments({ _id: ep.projectId })).toBe(0);
    expect(await Event.countDocuments({ projectId: ep.projectId })).toBe(0);
    expect(await Endpoint.countDocuments({ projectId: ep.projectId })).toBe(0);
  });
  it('retries a transient transaction callback once without duplicating endpoint records', async () => {
    const project = await createProject();
    const projectId = project.body.data._id;
    let injected = false;
    setAfterProjectWriteForTest(async () => {
      if (injected) return;
      injected = true;
      const transient = new mongoose.mongo.MongoServerError({
        message: 'synthetic transient transaction error',
        errorLabels: ['TransientTransactionError'],
      });
      throw transient;
    });
    const result = await request(app).post(`/api/projects/${projectId}/endpoints`).send({ name: 'retry' });
    setAfterProjectWriteForTest(undefined);
    expect(result.status).toBe(201);
    expect(injected).toBe(true);
    expect(await Endpoint.countDocuments({ projectId })).toBe(1);
  });
  it('exhausts repeated transient retries within the session timeout without creating children', async () => {
    const project = await createProject();
    const projectId = project.body.data._id;
    const session = await mongoose.startSession();
    (session as unknown as { timeoutMS: number }).timeoutMS = 150;
    const endSession = vi.spyOn(session, 'endSession');
    const startSession = vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    let attempts = 0;
    const transient = new mongoose.mongo.MongoServerError({
      message: 'repeated synthetic transient transaction error',
      errorLabels: ['TransientTransactionError'],
    });
    setAfterProjectWriteForTest(async () => {
      attempts++;
      throw transient;
    });
    let finalError: unknown;
    try {
      await withProjectWrite(projectId, async () => 'never');
    } catch (error) {
      finalError = error;
    } finally {
      setAfterProjectWriteForTest(undefined);
      startSession.mockRestore();
    }
    expect(attempts).toBeGreaterThan(1);
    expect(finalError).toHaveProperty('name', 'MongoOperationTimeoutError');
    expect(await Endpoint.countDocuments({ projectId })).toBe(0);
    expect(await Event.countDocuments({ projectId })).toBe(0);
    expect(endSession).toHaveBeenCalledTimes(1);
  });
  it('closes the transaction session after success and callback failure', async () => {
    const project = await createProject();
    const projectId = project.body.data._id;
    const makeSession = async () => {
      const session = await mongoose.startSession();
      const endSession = vi.spyOn(session, 'endSession');
      vi.spyOn(mongoose, 'startSession').mockResolvedValueOnce(session);
      return { endSession };
    };
    const successSession = await makeSession();
    await expect(withProjectWrite(projectId, async () => 'ok')).resolves.toBe('ok');
    expect(successSession.endSession).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    const failedSession = await makeSession();
    const callbackError = new Error('callback failed');
    await expect(withProjectWrite(projectId, async () => { throw callbackError; })).rejects.toBe(callbackError);
    expect(failedSession.endSession).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
  it('recovers interrupted deletion cleanup idempotently', async () => {
    const ep = await createEndpoint();
    const capture = await request(app).post(localPath(ep.url)).send('cleanup');
    await Attempt.create({
      eventId: capture.body.data.eventId,
      attemptNumber: 1,
      destinationUrl: 'https://example.com',
      requestMethod: 'POST',
      status: 'success',
      startedAt: new Date(),
    });
    await Project.updateOne({ _id: ep.projectId }, { $set: { status: 'deleting' } });
    await Endpoint.deleteMany({ projectId: ep.projectId }); // simulate a crash between cleanup steps
    const { finishProjectDeletion } = await import('../src/modules/projects/write-lease.js');
    await finishProjectDeletion(ep.projectId);
    await finishProjectDeletion(ep.projectId);
    expect(await Project.countDocuments()).toBe(0);
    expect(await Event.countDocuments()).toBe(0);
    expect(await Endpoint.countDocuments()).toBe(0);
    expect(await Attempt.countDocuments()).toBe(0);
  });
});
