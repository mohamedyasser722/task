import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssignedUserStatus, UserLookup } from '../users-client/user-lookup';
import { UsersClient } from '../users-client/users.client';
import { CreateTaskDto } from './dto/create-task.dto';
import { TaskResponseDto } from './dto/task-response.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './task.entity';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasks: Repository<Task>,
    private readonly usersClient: UsersClient,
  ) {}

  /**
   * The user is validated before anything is written. If the Users Service
   * cannot confirm the user, no task is created - see
   * docs/adr/0001-cross-service-failure-policy.md.
   */
  async create(dto: CreateTaskDto): Promise<TaskResponseDto> {
    const lookup = await this.usersClient.validate(dto.assignedUserId);
    this.requireConfirmedUser(lookup);

    const task = await this.tasks.save(this.tasks.create(dto));
    return this.toResponse(task, lookup);
  }

  /**
   * Deliberately not enriched, filtered or not. Enriching a list of N tasks
   * would mean N calls to the Users Service, and one slow response would stall
   * the whole list. The single-task read is where enrichment belongs.
   *
   * Enriching the filtered list would additionally close a loop, once the Users
   * Service can ask for one person's tasks: answering that question would send
   * the Tasks Service straight back to the Users Service. Leaving this path off
   * the boundary is what keeps the two directions of communication apart.
   *
   * An assignedUserId that no longer belongs to any user simply matches its
   * dangling assignments. This service cannot tell the difference and does not
   * need to.
   */
  findAll(assignedUserId?: string): Promise<Task[]> {
    return this.tasks.find({
      where: assignedUserId ? { assignedUserId } : {},
      order: { dueDate: 'ASC', title: 'ASC' },
    });
  }

  /**
   * A degraded read: the task comes from our own database and is worth
   * returning whether or not the Users Service answers. A failed enrichment
   * changes assignedUserStatus, never the status code.
   */
  async findOne(id: string): Promise<TaskResponseDto> {
    const task = await this.findTaskOrThrow(id);
    const lookup = await this.usersClient.enrich(task.assignedUserId);
    return this.toResponse(task, lookup);
  }

  async update(id: string, dto: UpdateTaskDto): Promise<TaskResponseDto> {
    const task = await this.findTaskOrThrow(id);

    const reassigning =
      dto.assignedUserId !== undefined && dto.assignedUserId !== task.assignedUserId;

    // Only a changed assignment needs validating. Re-validating an assignment
    // that is not being touched would make every edit fail whenever Users is
    // down, for no gain.
    let lookup: UserLookup | undefined;
    if (reassigning) {
      lookup = await this.usersClient.validate(dto.assignedUserId as string);
      this.requireConfirmedUser(lookup);
    }

    Object.assign(task, dto);
    const saved = await this.tasks.save(task);

    // Reuse the validation result when we just fetched it; otherwise enrich
    // with the same soft-degrade rules as a read.
    return this.toResponse(saved, lookup ?? (await this.usersClient.enrich(saved.assignedUserId)));
  }

  async remove(id: string): Promise<void> {
    const result = await this.tasks.delete(id);
    if (!result.affected) {
      throw new NotFoundException(`Task with id "${id}" not found`);
    }
  }

  private async findTaskOrThrow(id: string): Promise<Task> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) {
      throw new NotFoundException(`Task with id "${id}" not found`);
    }
    return task;
  }

  /**
   * The single place the write-path policy lives, and the distinction the whole
   * design turns on:
   *
   * - Users answered "no such user" -> the client's request is invalid -> 404.
   * - Users could not be reached    -> we know nothing about the user  -> 503.
   *
   * Collapsing these into one status would tell the client a lie in one of the
   * two cases. A 404 says "stop, this will never work"; a 503 says "try again".
   */
  private requireConfirmedUser(lookup: UserLookup): void {
    if (lookup.status === AssignedUserStatus.OK) {
      return;
    }
    if (lookup.status === AssignedUserStatus.NOT_FOUND) {
      throw new NotFoundException('Assigned user not found');
    }
    throw new ServiceUnavailableException(
      `Cannot verify the assigned user: ${lookup.reason}`,
    );
  }

  private toResponse(task: Task, lookup: UserLookup): TaskResponseDto {
    return {
      task,
      assignedUser: lookup.user,
      assignedUserStatus: lookup.status,
    };
  }
}
