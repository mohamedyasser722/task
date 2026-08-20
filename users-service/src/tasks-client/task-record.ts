import { ApiProperty } from '@nestjs/swagger';

/**
 * A Task as the Tasks Service reports it, described here only so the contract
 * this service depends on is discoverable in Swagger.
 *
 * Nothing is transformed or validated against this shape, and nothing is
 * stored: the array the Tasks Service returns is passed through to the caller
 * verbatim, keeping ADR-0002's boundary intact in this direction too. Users
 * owns Users; Tasks owns Tasks.
 */
export class TaskRecord {
  @ApiProperty({ format: 'uuid', example: 'a7c9e21e-5b3a-4f10-9e2b-7d6c5a4b3e2f' })
  id: string;

  @ApiProperty({ example: 'Prepare onboarding docs' })
  title: string;

  @ApiProperty({ example: 'Draft the intern onboarding checklist', nullable: true })
  description: string | null;

  /**
   * Left as a string rather than mirrored as an enum. The lifecycle of a Task
   * belongs to the Tasks Service, and a second copy of its vocabulary here
   * would drift silently the moment that service added a value.
   */
  @ApiProperty({ example: 'TODO' })
  status: string;

  @ApiProperty({ example: '2026-07-25', nullable: true, description: 'YYYY-MM-DD' })
  dueDate: string | null;

  @ApiProperty({ format: 'uuid', example: '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d' })
  assignedUserId: string;
}
