import { ApiProperty } from '@nestjs/swagger';
import { AssignedUserStatus } from '../../users-client/user-lookup';
import { Task } from '../task.entity';

export class AssignedUserDto {
  @ApiProperty({ example: 'Samy Adel' })
  name: string;

  @ApiProperty({ example: 'samy.adel@example.com' })
  email: string;
}

/**
 * The enriched shape the brief specifies, plus assignedUserStatus.
 *
 * That extra field is what makes `assignedUser: null` actionable - without it a
 * client cannot tell a deleted user from an unreachable Users Service.
 */
export class TaskResponseDto {
  @ApiProperty({ type: Task })
  task: Task;

  @ApiProperty({
    type: AssignedUserDto,
    nullable: true,
    description: 'Fetched live from the Users Service. Null unless status is OK.',
  })
  assignedUser: AssignedUserDto | null;

  @ApiProperty({
    enum: AssignedUserStatus,
    description:
      'OK: user fetched. NOT_FOUND: the user no longer exists (dangling ' +
      'assignment). UNAVAILABLE: the Users Service could not be reached, so ' +
      'nothing is known either way - retry later.',
  })
  assignedUserStatus: AssignedUserStatus;
}
