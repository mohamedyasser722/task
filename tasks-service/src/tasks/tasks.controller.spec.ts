import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { FindManyOptions, FindOptionsWhere, Repository } from 'typeorm';
import { UsersClient } from '../users-client/users.client';
import { Task, TaskStatus } from './task.entity';
import { TasksModule } from './tasks.module';

const SAMY = '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d';
const NOUR = 'b2d4e6f8-1a3c-4e5b-9d7f-2c4e6a8b0d1f';
/** A User who was deleted while still holding an Assignment. */
const DELETED_USER = 'c1e3a5b7-9d2f-4c6e-8a1b-3d5f7a9c1e3b';
/** A User who exists and has never been given any work. */
const UNBURDENED_USER = 'd4f6a8c0-2e4b-4d8f-a1c3-5e7b9d1f3a5c';

const task = (id: string, title: string, assignedUserId: string): Task =>
  ({
    id,
    title,
    description: null,
    status: TaskStatus.TODO,
    dueDate: '2026-07-25',
    assignedUserId,
  }) as Task;

const STORED_TASKS: Task[] = [
  task('a7c9e21e-5b3a-4f10-9e2b-7d6c5a4b3e2f', 'Prepare onboarding docs', SAMY),
  task('e5d4c3b2-a190-4f8e-9d7c-6b5a4f3e2d1c', 'Review the intern brief', SAMY),
  task('1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d', 'Book the retro room', NOUR),
  // The Assignment outlived its User. Dangling, and expected to stay reachable.
  task('9f8e7d6c-5b4a-4392-8180-7f6e5d4c3b2a', 'Archive last quarter notes', DELETED_USER),
];

/**
 * Stands in for Postgres rather than recording calls. The tests describe what a
 * client gets back, so the double has to answer a `where` the way a database
 * would - which lets every assertion below be about a response body instead of
 * about how the repository happened to be called.
 */
const storedTasksRepository = () => ({
  find: jest.fn(async (options?: FindManyOptions<Task>): Promise<Task[]> => {
    const where = options?.where as FindOptionsWhere<Task> | undefined;
    const assignedUserId = where?.assignedUserId;
    return assignedUserId === undefined
      ? [...STORED_TASKS]
      : STORED_TASKS.filter((stored) => stored.assignedUserId === assignedUserId);
  }),
});

const titlesOf = (body: Task[]) => body.map((found) => found.title);

describe('GET /tasks (over HTTP)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const module = await Test.createTestingModule({ imports: [TasksModule] })
      .overrideProvider(getRepositoryToken(Task))
      .useValue(storedTasksRepository() as unknown as Repository<Task>)
      // Stubbed so that a test failure can never be a real network call. The
      // list path must not reach it at all - see the enrichment test below.
      .overrideProvider(UsersClient)
      .useValue({ validate: jest.fn(), enrich: jest.fn(), ping: jest.fn() })
      .compile();

    app = module.createNestApplication();
    // Mirrors main.ts. Without the same pipe the validation cases below would
    // silently pass through, and the endpoint under test would not be the one
    // that ships.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const get = (url: string) => request(app.getHttpServer()).get(url);

  describe('filtering by Assignment', () => {
    it('returns only the tasks assigned to that user', async () => {
      const { body } = await get(`/tasks?assignedUserId=${SAMY}`).expect(200);

      expect(titlesOf(body)).toEqual(['Prepare onboarding docs', 'Review the intern brief']);
    });

    it('returns every task when no filter is given', async () => {
      const { body } = await get('/tasks').expect(200);

      expect(titlesOf(body)).toEqual([
        'Prepare onboarding docs',
        'Review the intern brief',
        'Book the retro room',
        'Archive last quarter notes',
      ]);
    });

    it('returns 200 and an empty list for a user with no tasks', async () => {
      // "No work assigned" is a normal answer about a real person, not a 404.
      const { body } = await get(`/tasks?assignedUserId=${UNBURDENED_USER}`).expect(200);

      expect(body).toEqual([]);
    });

    it('still returns a task with a dangling assignment', async () => {
      // A dangling assignment is a permanent, expected state. Hiding those
      // tasks would make deleting a User quietly destroy work.
      const { body } = await get(`/tasks?assignedUserId=${DELETED_USER}`).expect(200);

      expect(titlesOf(body)).toEqual(['Archive last quarter notes']);
    });

    it('does not enrich the filtered list', async () => {
      // Load-bearing: enrichment here would let a request that entered the
      // Users Service come straight back to it. Bare tasks, no assignedUser.
      const { body } = await get(`/tasks?assignedUserId=${SAMY}`).expect(200);

      expect(body[0]).not.toHaveProperty('assignedUser');
      expect(body[0]).not.toHaveProperty('assignedUserStatus');
      expect(body[0].assignedUserId).toBe(SAMY);
    });
  });

  describe('rejecting a request that cannot mean what it says', () => {
    it('returns 400 when assignedUserId is not a uuid', async () => {
      // An empty list would let the caller believe the person has no work.
      await get('/tasks?assignedUserId=not-a-uuid').expect(400);
    });

    it('returns 400 for an unrecognised query parameter', async () => {
      // A typo in a filter name must fail loudly rather than return everything.
      await get(`/tasks?assignedUsrId=${SAMY}`).expect(400);
    });
  });
});
