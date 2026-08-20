import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

/**
 * Exists so the global ValidationPipe has something to validate.
 *
 * `whitelist` and `forbidNonWhitelisted` only apply to a typed object, so
 * without this class a misspelled filter would be dropped on the floor and the
 * request answered with every task in the system - the opposite of what the
 * caller asked for, reported as a success.
 */
export class ListTasksQueryDto {
  /**
   * A user id that no longer resolves is accepted rather than rejected: a
   * dangling assignment is an expected state, and its tasks must stay
   * reachable. Nothing here crosses the service boundary to check.
   */
  @ApiPropertyOptional({
    format: 'uuid',
    example: '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d',
    description:
      'Return only the tasks assigned to this user. Omit it to list every task.',
  })
  @IsOptional()
  @IsUUID()
  assignedUserId?: string;
}
