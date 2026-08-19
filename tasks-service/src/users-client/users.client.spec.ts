import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { NEVER, Observable, defer, of, throwError } from 'rxjs';
import { AssignedUserStatus } from './user-lookup';
import { UsersClient } from './users.client';

const TIMEOUT_MS = 60;

const config = {
  getOrThrow: (key: string) =>
    ({ USERS_SERVICE_URL: 'http://users.test' })[key] as string,
  get: (key: string) =>
    ({ USERS_SERVICE_TIMEOUT_MS: String(TIMEOUT_MS) })[key] as string,
} as unknown as ConfigService;

/** An error shaped the way axios shapes one, since that is what the client reads. */
const axiosFailure = (parts: Partial<AxiosError>): AxiosError =>
  ({ isAxiosError: true, ...parts }) as AxiosError;

const httpError = (status: number) => axiosFailure({ response: { status } as never });
const connectionRefused = () => axiosFailure({ code: 'ECONNREFUSED' });

/**
 * HttpService.get() returns a *cold* observable: it fires the request inside
 * subscribe, so re-subscribing re-issues it. That is the only reason retry()
 * works at all, so the mock has to behave the same way - a hot observable would
 * make a retry silently replay the first outcome forever.
 */
const coldResponses = (behaviours: Array<() => Observable<unknown>>) => {
  const attempts = { count: 0 };
  const observable = defer(() => {
    const behaviour = behaviours[Math.min(attempts.count, behaviours.length - 1)];
    attempts.count += 1;
    return behaviour();
  });
  return { observable, attempts };
};

const userPayload = {
  data: { id: 'u1', name: 'Samy Adel', email: 'samy.adel@example.com' },
};

describe('UsersClient', () => {
  let get: jest.Mock;
  let client: UsersClient;

  beforeEach(() => {
    get = jest.fn();
    client = new UsersClient({ get } as unknown as HttpService, config);
  });

  describe('classifying what happened', () => {
    it('reports OK and carries name and email when the user exists', async () => {
      get.mockReturnValue(
        of({ data: { id: 'u1', name: 'Samy Adel', email: 'samy.adel@example.com' } }),
      );

      const lookup = await client.validate('u1');

      expect(lookup).toEqual({
        status: AssignedUserStatus.OK,
        user: { name: 'Samy Adel', email: 'samy.adel@example.com' },
      });
    });

    it('reports NOT_FOUND when Users answers cleanly with a 404', async () => {
      get.mockReturnValue(throwError(() => httpError(404)));

      const lookup = await client.validate('gone');

      expect(lookup.status).toBe(AssignedUserStatus.NOT_FOUND);
      expect(lookup.user).toBeNull();
    });

    it('reports UNAVAILABLE when Users returns a 500', async () => {
      get.mockReturnValue(throwError(() => httpError(500)));

      const lookup = await client.validate('u1');

      expect(lookup.status).toBe(AssignedUserStatus.UNAVAILABLE);
    });

    it('reports UNAVAILABLE when the connection is refused', async () => {
      get.mockReturnValue(throwError(() => connectionRefused()));

      const lookup = await client.enrich('u1');

      expect(lookup.status).toBe(AssignedUserStatus.UNAVAILABLE);
      expect(lookup).toHaveProperty('reason', expect.stringContaining('ECONNREFUSED'));
    });

    it('reports UNAVAILABLE, not NOT_FOUND, when Users never responds', async () => {
      get.mockReturnValue(NEVER);

      const lookup = await client.enrich('u1');

      expect(lookup.status).toBe(AssignedUserStatus.UNAVAILABLE);
      expect(lookup).toHaveProperty('reason', expect.stringContaining('did not respond'));
    });

    it('reports UNAVAILABLE for a non-404 4xx, because that still confirms nothing', async () => {
      get.mockReturnValue(throwError(() => httpError(400)));

      const lookup = await client.validate('u1');

      expect(lookup.status).toBe(AssignedUserStatus.UNAVAILABLE);
    });
  });

  describe('retrying', () => {
    it('retries a write-path lookup once after a dropped connection', async () => {
      const { observable, attempts } = coldResponses([
        () => throwError(() => connectionRefused()),
        () => of(userPayload),
      ]);
      get.mockReturnValue(observable);

      const lookup = await client.validate('u1');

      expect(lookup.status).toBe(AssignedUserStatus.OK);
      expect(attempts.count).toBe(2);
    });

    it('gives up after one retry rather than hammering a service that is down', async () => {
      const { observable, attempts } = coldResponses([
        () => throwError(() => connectionRefused()),
      ]);
      get.mockReturnValue(observable);

      const lookup = await client.validate('u1');

      expect(lookup.status).toBe(AssignedUserStatus.UNAVAILABLE);
      expect(attempts.count).toBe(2);
    });

    it('does not retry a 404 - Users has already answered', async () => {
      const { observable, attempts } = coldResponses([() => throwError(() => httpError(404))]);
      get.mockReturnValue(observable);

      await client.validate('gone');

      expect(attempts.count).toBe(1);
    });

    it('never retries an enrichment - a degraded read must fail fast', async () => {
      const { observable, attempts } = coldResponses([
        () => throwError(() => connectionRefused()),
      ]);
      get.mockReturnValue(observable);

      await client.enrich('u1');

      expect(attempts.count).toBe(1);
    });
  });
});
