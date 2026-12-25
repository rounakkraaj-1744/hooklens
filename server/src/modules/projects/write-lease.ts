import mongoose from 'mongoose';
import { Project } from './project.model.js';
import { Endpoint } from '../endpoints/endpoint.model.js';
import { Event } from '../events/event.model.js';
import { Attempt } from '../attempts/attempt.model.js';
import { HttpError } from '../../middleware/errors.js';

export let afterProjectWriteForTest: ((projectId: string) => Promise<void>) | undefined;

export function setAfterProjectWriteForTest(hook?: (projectId: string) => Promise<void>) {
  afterProjectWriteForTest = hook;
}
export let beforeDeletionTransitionForTest: ((projectId: string) => Promise<void>) | undefined;
export function setBeforeDeletionTransitionForTest(hook?: (projectId: string) => Promise<void>) {
  beforeDeletionTransitionForTest = hook;
}

export async function withProjectWrite<T>(projectId: string, work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      const project = await Project.updateOne(
        { _id: projectId, status: 'active' },
        { $inc: { writeSerial: 1 } },
        { session },
      );
      if (project.matchedCount !== 1)
        throw new HttpError(409, 'Project is deleting or unavailable');
      await afterProjectWriteForTest?.(projectId);
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function finishProjectDeletion(projectId: string): Promise<void> {
  await beforeDeletionTransitionForTest?.(projectId);
  // A single-document conditional update is atomic and participates in the
  // same write-conflict ordering as child transactions. Keep cleanup outside
  // transactions so an interrupted cleanup can be resumed.
  const transition = await Project.updateOne(
    { _id: projectId, status: 'active' },
    { $set: { status: 'deleting', deleteStartedAt: new Date() } },
  );
  if (transition.matchedCount === 0 && !(await Project.exists({ _id: projectId, status: 'deleting' }))) {
    if (!(await Project.exists({ _id: projectId })))
      return;
    throw new HttpError(409, 'Project is deleting');
  }

  const project = await Project.exists({ _id: projectId, status: 'deleting' });

  if (!project)
    return;

  const eventIds = await Event.find({ projectId }).distinct('_id');

  await Attempt.deleteMany({ eventId: { $in: eventIds } });
  await Event.deleteMany({ projectId });
  await Endpoint.deleteMany({ projectId });
  await Project.deleteOne({ _id: projectId, status: 'deleting' });
}
