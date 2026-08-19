import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

/**
 * A Task: one unit of work, with exactly one assigned user.
 *
 * `assignedUserId` is the whole of the assignment. No name, no email, no copy of
 * anything the Users Service owns - see
 * docs/adr/0002-tasks-reference-users-by-id-only.md. There is deliberately no
 * foreign key here: the referenced row lives in another database entirely, and
 * may stop existing without this service being told.
 */
@Entity('tasks')
export class Task {
  @ApiProperty({ format: 'uuid', example: 'a7c9e21e-5b3a-4f10-9e2b-7d6c5a4b3e2f' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 'Prepare onboarding docs' })
  @Column({ type: 'varchar', length: 255 })
  title: string;

  @ApiProperty({ example: 'Draft the intern onboarding checklist', nullable: true })
  @Column({ type: 'text', nullable: true })
  description: string | null;

  @ApiProperty({ enum: TaskStatus, example: TaskStatus.TODO })
  @Column({ type: 'enum', enum: TaskStatus, default: TaskStatus.TODO })
  status: TaskStatus;

  @ApiProperty({ example: '2026-07-25', nullable: true, description: 'YYYY-MM-DD' })
  @Column({ type: 'date', nullable: true })
  dueDate: string | null;

  @ApiProperty({ format: 'uuid', example: '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d' })
  @Column({ type: 'uuid' })
  assignedUserId: string;
}
