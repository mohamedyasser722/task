import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { TaskRecord } from '../tasks-client/task-record';
import { TasksClient } from '../tasks-client/tasks.client';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './user.entity';

/** Postgres error code for a unique constraint violation. */
const UNIQUE_VIOLATION = '23505';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly tasksClient: TasksClient,
  ) {}

  async create(dto: CreateUserDto): Promise<User> {
    try {
      return await this.users.save(this.users.create(dto));
    } catch (error) {
      throw this.asHttpError(error, dto.email);
    }
  }

  findAll(): Promise<User[]> {
    return this.users.find({ order: { name: 'ASC' } });
  }

  async findOne(id: string): Promise<User> {
    const user = await this.users.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User with id "${id}" not found`);
    }
    return user;
  }

  /**
   * The work this person is responsible for, fetched live from the Tasks
   * Service. Nothing about tasks is stored here.
   *
   * The local lookup comes first and deliberately so: an unknown person is a
   * 404 this service can answer on its own, and asking another service about
   * somebody we already know nothing about would spend a network call to learn
   * nothing - and would make a 404 depend on the Tasks Service being up.
   *
   * If the Tasks Service cannot answer, TasksClient throws and the request
   * fails with 503 rather than reporting an empty list. See
   * docs/adr/0004-users-tasks-read-fails-rather-than-degrading.md.
   */
  async findTasks(id: string): Promise<TaskRecord[]> {
    await this.findOne(id);
    return this.tasksClient.listForUser(id);
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(id);
    Object.assign(user, dto);
    try {
      return await this.users.save(user);
    } catch (error) {
      throw this.asHttpError(error, dto.email);
    }
  }

  /**
   * Deleting a User deliberately does not touch the Tasks Service. Tasks assigned
   * to this person keep pointing at an id that no longer resolves - a dangling
   * assignment - and reads of those tasks report assignedUserStatus NOT_FOUND.
   * See docs/adr/0002-tasks-reference-users-by-id-only.md.
   */
  async remove(id: string): Promise<void> {
    const result = await this.users.delete(id);
    if (!result.affected) {
      throw new NotFoundException(`User with id "${id}" not found`);
    }
  }

  /**
   * A duplicate email is a client mistake, not a server fault. Left untranslated
   * the driver error escapes as an unhandled 500, so it becomes a 409 here.
   */
  private asHttpError(error: unknown, email?: string): unknown {
    const driverCode =
      error instanceof QueryFailedError
        ? (error.driverError as { code?: string })?.code
        : undefined;

    if (driverCode === UNIQUE_VIOLATION) {
      return new ConflictException(`A user with email "${email}" already exists`);
    }
    return error;
  }
}
