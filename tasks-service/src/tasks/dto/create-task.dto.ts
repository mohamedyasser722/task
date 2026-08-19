import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { TaskStatus } from '../task.entity';

export class CreateTaskDto {
  @ApiProperty({ example: 'Prepare onboarding docs', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({ example: 'Draft the intern onboarding checklist' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: TaskStatus, default: TaskStatus.TODO })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  /** Past dates are accepted: backdating a task is legitimate, not an error. */
  @ApiPropertyOptional({ example: '2026-07-25', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  /**
   * Required. Every task has an assignee, so every task exercises the call to
   * the Users Service - an optional assignee would create a create-path that
   * never crosses the service boundary at all.
   */
  @ApiProperty({
    format: 'uuid',
    example: '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d',
    description: 'Must resolve to an existing user in the Users Service',
  })
  @IsUUID()
  assignedUserId: string;
}
