import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { firstValueFrom, timeout } from 'rxjs';
import { TaskRecord } from './task-record';

const DEFAULT_TIMEOUT_MS = 3000;

/**
 * The only thing in this service that knows the Tasks Service exists.
 *
 * The mirror image of UsersClient in the Tasks Service, with one deliberate
 * difference: that client reports what happened and lets its caller decide,
 * because the same failure is fatal on a write and survivable on a read. Here
 * there is only one caller and only one honest answer. The whole response is
 * data owned by the Tasks Service, so a failure leaves nothing to return, and
 * this throws rather than making every caller re-derive that. See
 * docs/adr/0004-users-tasks-read-fails-rather-than-degrading.md.
 *
 * No call is made until a request arrives, so the Users Service boots normally
 * while the Tasks Service is down.
 */
@Injectable()
export class TasksClient {
  private readonly logger = new Logger(TasksClient.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly http: HttpService,
    config: ConfigService,
  ) {
    // getOrThrow: booting with no Tasks URL configured is not a working
    // service, and failing at startup beats failing on the first read.
    this.baseUrl = config.getOrThrow<string>('TASKS_SERVICE_URL').replace(/\/+$/, '');
    this.timeoutMs = Number(
      config.get<string>('TASKS_SERVICE_TIMEOUT_MS') ?? DEFAULT_TIMEOUT_MS,
    );
  }

  /**
   * The tasks assigned to one user, exactly as the Tasks Service returns them:
   * unenriched, so a request that entered the Users Service can never send the
   * Tasks Service straight back here.
   *
   * Not retried, unlike the write-path lookup in the other direction. That
   * retry exists to stop a dropped connection rejecting a legitimate write;
   * this is a read the caller can simply repeat, and a single attempt keeps the
   * failure fast.
   */
  async listForUser(userId: string): Promise<TaskRecord[]> {
    const url = `${this.baseUrl}/tasks`;

    try {
      const response = await firstValueFrom(
        this.http
          .get<TaskRecord[]>(url, { params: { assignedUserId: userId } })
          .pipe(timeout(this.timeoutMs)),
      );
      return response.data;
    } catch (error) {
      const reason = this.describe(error);
      this.logger.warn(`Tasks Service list failed for user ${userId}: ${reason}`);
      throw new ServiceUnavailableException(reason);
    }
  }

  /**
   * Every failure lands here, including a 4xx that says our own request was
   * wrong. That is deliberate: the distinction a caller needs is between "this
   * person has no tasks" and "we do not know what tasks this person has", and
   * anything short of a successful response is the second one. Returning an
   * empty list for any of these would report the wrong one.
   */
  private describe(error: unknown): string {
    const status = (error as AxiosError)?.isAxiosError
      ? (error as AxiosError).response?.status
      : undefined;

    if (status !== undefined) {
      return `Tasks Service responded with HTTP ${status}`;
    }
    if ((error as { name?: string })?.name === 'TimeoutError') {
      return `Tasks Service did not respond within ${this.timeoutMs}ms`;
    }
    const code = (error as AxiosError)?.code;
    return code
      ? `Could not reach the Tasks Service (${code})`
      : 'Could not reach the Tasks Service';
  }
}
