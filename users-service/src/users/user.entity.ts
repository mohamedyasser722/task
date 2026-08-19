import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A User: a person who can be given work.
 *
 * This service owns User data outright. The Tasks Service holds nothing but the
 * id of an assigned User and asks for the rest over HTTP - see
 * docs/adr/0002-tasks-reference-users-by-id-only.md.
 */
@Entity('users')
export class User {
  @ApiProperty({ format: 'uuid', example: '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 'Samy Adel' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ example: 'samy.adel@example.com' })
  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @ApiProperty({ example: 'Engineering', nullable: true })
  @Column({ type: 'varchar', length: 255, nullable: true })
  department: string | null;
}
