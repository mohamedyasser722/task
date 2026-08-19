import { PartialType } from '@nestjs/swagger';
import { CreateTaskDto } from './create-task.dto';

/**
 * PUT is a partial update: omitted fields keep their current value.
 *
 * assignedUserId becomes optional, but stays a uuid when present - so a task can
 * be reassigned or left alone, and never unassigned.
 */
export class UpdateTaskDto extends PartialType(CreateTaskDto) {}
