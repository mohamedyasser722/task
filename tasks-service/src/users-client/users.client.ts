import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { firstValueFrom, retry, timeout, timer } from 'rxjs';
import { AssignedUserStatus, UserLookup } from './user-lookup';

const DEFAULT_TIMEOUT_MS = 3000;
const RETRY_DELAY_MS = 200;

interface UserRecord {
  id: string;
  name: string;
  email: string;
}

/**
 * The only thing in this service that knows the Users Service exists.
 *
 * It never throws for a failed lookup. It reports what happened and lets the
 * caller decide whether that outcome is fatal, because the same failure means
 * different things depending on the operation: on a write it must stop the
 * request, on a read it must not. Keeping that judgement out of here is what
 * lets both policies live in one obvious place in TasksService.
 */
@Injectable()
export class UsersClient {
  private readonly logger = new Logger(UsersClient.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly http: HttpService,
    config: ConfigService,
  ) {
    // getOrThrow: booting with no Users URL configured is not a working service,
    // and failing at startup beats failing on the first task created.
    this.baseUrl = config.getOrThrow<string>('USERS_SERVICE_URL').replace(/\/+$/, '');
    this.timeoutMs = Number(
      config.get<string>('USERS_SERVICE_TIMEOUT_MS') ?? DEFAULT_TIMEOUT_MS,
    );
  }

  /**
   * Used before a write, where the answer decides whether the write happens.
   * Retried once, because a single dropped connection should not reject a
   * user's legitimate request - and this is an idempotent GET, so retrying
   * it is free of side effects.
   */
  validate(userId: string): Promise<UserLookup> {
    return this.lookup(userId, 1);
  }

  /**
   * Used to enrich a read. Never retried: the whole point of a degraded read
   * is to give up quickly and still return the task.
   */
  enrich(userId: string): Promise<UserLookup> {
    return this.lookup(userId, 0);
  }

  /**
   * Cheap reachability probe for the health endpoint. Not part of any request
   * path - nothing decides anything based on this.
   */
  async ping(): Promise<boolean> {
    try {
      await firstValueFrom(
        this.http.get(`${this.baseUrl}/health`).pipe(timeout(this.timeoutMs)),
      );
      return true;
    } catch {
      return false;
    }
  }

  private async lookup(userId: string, retries: number): Promise<UserLookup> {
    const url = `${this.baseUrl}/users/${userId}`;

    try {
      const response = await firstValueFrom(
        this.http.get<UserRecord>(url).pipe(
          timeout(this.timeoutMs),
          retry({
            count: retries,
            delay: (error) => {
              // Users answered with a 4xx - it has made up its mind. Retrying
              // an answer is not the same as retrying a failure.
              if (this.isClientError(error)) {
                throw error;
              }
              return timer(RETRY_DELAY_MS);
            },
          }),
        ),
      );

      const { name, email } = response.data;
      return { status: AssignedUserStatus.OK, user: { name, email } };
    } catch (error) {
      return this.classify(error, userId);
    }
  }

  private classify(error: unknown, userId: string): UserLookup {
    if (this.statusOf(error) === 404) {
      return { status: AssignedUserStatus.NOT_FOUND, user: null };
    }

    const reason = this.describe(error);
    this.logger.warn(`Users Service lookup failed for user ${userId}: ${reason}`);
    return { status: AssignedUserStatus.UNAVAILABLE, user: null, reason };
  }

  private isClientError(error: unknown): boolean {
    const status = this.statusOf(error);
    return status !== undefined && status >= 400 && status < 500;
  }

  private statusOf(error: unknown): number | undefined {
    return (error as AxiosError)?.isAxiosError ? (error as AxiosError).response?.status : undefined;
  }

  /**
   * Anything that is not a clean 404 lands here, including a non-404 4xx. That
   * is deliberate: a 400 from Users means our request was wrong, which still
   * leaves us unable to confirm the user exists - and "unable to confirm" is
   * never the same as "does not exist".
   */
  private describe(error: unknown): string {
    const status = this.statusOf(error);
    if (status !== undefined) {
      return `Users Service responded with HTTP ${status}`;
    }
    if ((error as { name?: string })?.name === 'TimeoutError') {
      return `Users Service did not respond within ${this.timeoutMs}ms`;
    }
    const code = (error as AxiosError)?.code;
    return code ? `Could not reach the Users Service (${code})` : 'Could not reach the Users Service';
  }
}
