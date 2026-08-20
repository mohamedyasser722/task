import { HttpService } from '@nestjs/axios';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AxiosError } from 'axios';
import { NEVER, Observable, defer, of, throwError } from 'rxjs';
import request from 'supertest';
import { FindOneOptions, Repository } from 'typeorm';
import { User } from './user.entity';
import { UsersModule } from './users.module';

/** Short so the "never responds" case does not make the suite wait 3 seconds. */
const TIMEOUT_MS = 60;

const SAMY = '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d';
/** A User who exists and has never been given any work. */
const UNBURDENED_USER = 'd4f6a8c0-2e4b-4d8f-a1c3-5e7b9d1f3a5c';
/** A well-formed id belonging to nobody. */
const UNKNOWN_USER = 'f0e1d2c3-b4a5-4968-8776-5a4b3c2d1e0f';

const user = (id: string, name: string, email: string): User =>
  ({ id, name, email, department: 'Engineering' }) as User;

const STORED_USERS: User[] = [
  user(SAMY, 'Samy Adel', 'samy.adel@example.com'),
  user(UNBURDENED_USER, 'Nour Hassan', 'nour.hassan@example.com'),
];

/**
 * Stands in for Postgres rather than recording calls, so every assertion below
 * can be about what a client receives instead of how the repository happened to
 * be used.
 */
const storedUsersRepository = () => ({
  findOne: jest.fn(
    async (options: FindOneOptions<User>): Promise<User | null> =>
      STORED_USERS.find((stored) => stored.id === (options.where as { id: string }).id) ??
      null,
  ),
});

/** Tasks shaped the way the Tasks Service returns them from GET /tasks. */
const STORED_TASKS = [
  {
    id: 'a7c9e21e-5b3a-4f10-9e2b-7d6c5a4b3e2f',
    title: 'Prepare onboarding docs',
    description: null,
    status: 'TODO',
    dueDate: '2026-07-25',
    assignedUserId: SAMY,
  },
  {
    id: 'e5d4c3b2-a190-4f8e-9d7c-6b5a4f3e2d1c',
    title: 'Review the intern brief',
    description: null,
    status: 'IN_PROGRESS',
    dueDate: '2026-07-28',
    assignedUserId: SAMY,
  },
];

/**
 * HttpService.get() returns a *cold* observable: the request is issued inside
 * subscribe, so nothing happens until something subscribes and every
 * subscription re-issues it. A hot stub silently misrepresents that - in
 * tasks-service/src/users-client/users.client.spec.ts exactly that mistake
 * produced a failure the production code did not have. defer() keeps it cold.
 */
const cold = <T>(behaviour: () => Observable<T>): Observable<T> => defer(behaviour);

/** An error shaped the way axios shapes one, since that is what the client reads. */
const axiosFailure = (parts: Partial<AxiosError>): AxiosError =>
  ({ isAxiosError: true, ...parts }) as AxiosError;

const httpError = (status: number) => axiosFailure({ response: { status } as never });
const connectionRefused = () => axiosFailure({ code: 'ECONNREFUSED' });

const titlesOf = (body: Array<{ title: string }>) => body.map((task) => task.title);

describe('GET /users/:id/tasks (over HTTP)', () => {
  let app: INestApplication;
  let get: jest.Mock;

  beforeEach(async () => {
    /**
     * Stands in for the Tasks Service rather than recording calls: it answers
     * the assignedUserId filter the way that service does. Individual tests
     * replace it when they need a failure instead of an answer.
     */
    get = jest.fn((_url: string, options?: { params?: { assignedUserId?: string } }) =>
      cold(() =>
        of({
          data: STORED_TASKS.filter(
            (stored) => stored.assignedUserId === options?.params?.assignedUserId,
          ),
        }),
      ),
    );

    const module = await Test.createTestingModule({
      imports: [
        // ignoreEnvFile: the real .env must not be able to change the timeout
        // these tests depend on.
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              TASKS_SERVICE_URL: 'http://tasks.test',
              TASKS_SERVICE_TIMEOUT_MS: String(TIMEOUT_MS),
            }),
          ],
        }),
        UsersModule,
      ],
    })
      .overrideProvider(getRepositoryToken(User))
      .useValue(storedUsersRepository() as unknown as Repository<User>)
      // The only seam. Everything between the route and this call - the pipes,
      // the local lookup, the client's failure classification, the status
      // mapping - runs for real.
      .overrideProvider(HttpService)
      .useValue({ get } as unknown as HttpService)
      .compile();

    app = module.createNestApplication();
    // Mirrors main.ts. Without the same pipe the endpoint under test would not
    // be the one that ships.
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

  const fetch = (url: string) => request(app.getHttpServer()).get(url);

  describe("reporting a person's workload", () => {
    it('returns the tasks assigned to that user', async () => {
      const { body } = await fetch(`/users/${SAMY}/tasks`).expect(200);

      expect(titlesOf(body)).toEqual([
        'Prepare onboarding docs',
        'Review the intern brief',
      ]);
    });

    it('returns 200 and an empty list for a user with no tasks', async () => {
      // "No work assigned" is a normal answer about a real person, not an error.
      const { body } = await fetch(`/users/${UNBURDENED_USER}/tasks`).expect(200);

      expect(body).toEqual([]);
    });

    it('returns a bare array, with no envelope around it', async () => {
      // There is no successful-but-incomplete case to report here, so there is
      // no companion status field to carry.
      const { body } = await fetch(`/users/${SAMY}/tasks`).expect(200);

      expect(Array.isArray(body)).toBe(true);
      expect(body[0]).not.toHaveProperty('assignedUser');
      expect(body[0]).not.toHaveProperty('assignedUserStatus');
    });
  });

  describe('answering locally first', () => {
    it('returns 404 for a user who does not exist, without calling the Tasks Service', async () => {
      await fetch(`/users/${UNKNOWN_USER}/tasks`).expect(404);

      // An unknown person is answerable here. Asking another service about
      // somebody we already know nothing about spends a network call to learn
      // nothing, and makes a 404 depend on that service being up.
      expect(get).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed user id', async () => {
      await fetch('/users/not-a-uuid/tasks').expect(400);

      expect(get).not.toHaveBeenCalled();
    });
  });

  describe('when the Tasks Service cannot answer', () => {
    it('returns 503 when the connection is refused', async () => {
      get.mockReturnValue(cold(() => throwError(() => connectionRefused())));

      const { body } = await fetch(`/users/${SAMY}/tasks`).expect(503);

      // Never 200 []: an empty list would be indistinguishable from this person
      // genuinely having no work, which is the lie the whole endpoint avoids.
      expect(body).not.toEqual([]);
    });

    it('returns 503 when the Tasks Service never responds', async () => {
      get.mockReturnValue(cold(() => NEVER));

      await fetch(`/users/${SAMY}/tasks`).expect(503);
    });

    it('returns 503 when the Tasks Service returns a 5xx', async () => {
      get.mockReturnValue(cold(() => throwError(() => httpError(500))));

      await fetch(`/users/${SAMY}/tasks`).expect(503);
    });
  });
});
