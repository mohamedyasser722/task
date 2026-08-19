import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssignedUserStatus, UserLookup } from '../users-client/user-lookup';
import { UsersClient } from '../users-client/users.client';
import { Task, TaskStatus } from './task.entity';
import { TasksService } from './tasks.service';

const ASSIGNEE = '3f1b2c40-9d21-4a2e-8c3a-1e2f3a4b5c6d';
const OTHER_ASSIGNEE = '11111111-2222-3333-4444-555555555555';

const found: UserLookup = {
  status: AssignedUserStatus.OK,
  user: { name: 'Samy Adel', email: 'samy.adel@example.com' },
};
const deleted: UserLookup = { status: AssignedUserStatus.NOT_FOUND, user: null };
const unreachable: UserLookup = {
  status: AssignedUserStatus.UNAVAILABLE,
  user: null,
  reason: 'Could not reach the Users Service (ECONNREFUSED)',
};

const existingTask = (): Task =>
  ({
    id: 'a7c9e21e-5b3a-4f10-9e2b-7d6c5a4b3e2f',
    title: 'Prepare onboarding docs',
    description: null,
    status: TaskStatus.TODO,
    dueDate: '2026-07-25',
    assignedUserId: ASSIGNEE,
  }) as Task;

describe('TasksService', () => {
  let service: TasksService;
  let repo: jest.Mocked<Repository<Task>>;
  let usersClient: { validate: jest.Mock; enrich: jest.Mock };

  beforeEach(async () => {
    repo = {
      create: jest.fn((dto) => dto),
      save: jest.fn(async (task) => ({ ...existingTask(), ...task })),
      find: jest.fn(async () => []),
      findOne: jest.fn(async () => existingTask()),
      delete: jest.fn(async () => ({ affected: 1 })),
    } as unknown as jest.Mocked<Repository<Task>>;

    usersClient = { validate: jest.fn(), enrich: jest.fn() };

    const module = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(Task), useValue: repo },
        { provide: UsersClient, useValue: usersClient },
      ],
    }).compile();

    service = module.get(TasksService);
  });

  const newTask = () => ({ title: 'Prepare onboarding docs', assignedUserId: ASSIGNEE });

  describe('POST /tasks - the assignment must be confirmed before anything is written', () => {
    it('creates the task and enriches the response when the user exists', async () => {
      usersClient.validate.mockResolvedValue(found);

      const response = await service.create(newTask());

      expect(repo.save).toHaveBeenCalled();
      expect(response.assignedUser).toEqual(found.user);
      expect(response.assignedUserStatus).toBe(AssignedUserStatus.OK);
    });

    it('rejects with 404 when Users says the assigned user does not exist', async () => {
      usersClient.validate.mockResolvedValue(deleted);

      await expect(service.create(newTask())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects with 503, not 404, when Users cannot be reached', async () => {
      usersClient.validate.mockResolvedValue(unreachable);

      // The distinction the whole design turns on: an unreachable Users Service
      // tells us nothing about the user, so claiming 404 would be a lie.
      await expect(service.create(newTask())).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('writes nothing at all when the assignment cannot be confirmed', async () => {
      usersClient.validate.mockResolvedValue(unreachable);

      await expect(service.create(newTask())).rejects.toThrow();
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('GET /tasks/:id - a failed enrichment must not fail the read', () => {
    it('still returns the task when Users is unreachable', async () => {
      usersClient.enrich.mockResolvedValue(unreachable);

      const response = await service.findOne(existingTask().id);

      expect(response.task.title).toBe('Prepare onboarding docs');
      expect(response.assignedUser).toBeNull();
      expect(response.assignedUserStatus).toBe(AssignedUserStatus.UNAVAILABLE);
    });

    it('distinguishes a deleted user from an unreachable service', async () => {
      usersClient.enrich.mockResolvedValue(deleted);

      const response = await service.findOne(existingTask().id);

      expect(response.assignedUser).toBeNull();
      expect(response.assignedUserStatus).toBe(AssignedUserStatus.NOT_FOUND);
    });

    it('404s when the task itself is missing, without consulting Users', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
      expect(usersClient.enrich).not.toHaveBeenCalled();
    });
  });

  describe('GET /tasks - the list never crosses the service boundary', () => {
    it('calls the Users Service zero times', async () => {
      await service.findAll();

      expect(usersClient.validate).not.toHaveBeenCalled();
      expect(usersClient.enrich).not.toHaveBeenCalled();
    });
  });

  describe('PUT /tasks/:id - only a changed assignment is re-validated', () => {
    it('does not validate when assignedUserId is absent from the request', async () => {
      usersClient.enrich.mockResolvedValue(found);

      await service.update(existingTask().id, { title: 'Renamed' });

      expect(usersClient.validate).not.toHaveBeenCalled();
    });

    it('does not validate when assignedUserId is unchanged', async () => {
      usersClient.enrich.mockResolvedValue(found);

      await service.update(existingTask().id, { assignedUserId: ASSIGNEE });

      expect(usersClient.validate).not.toHaveBeenCalled();
    });

    it('validates the new user when the assignment changes', async () => {
      usersClient.validate.mockResolvedValue(found);

      await service.update(existingTask().id, { assignedUserId: OTHER_ASSIGNEE });

      expect(usersClient.validate).toHaveBeenCalledWith(OTHER_ASSIGNEE);
    });

    it('refuses the reassignment and saves nothing when the new user does not exist', async () => {
      usersClient.validate.mockResolvedValue(deleted);

      await expect(
        service.update(existingTask().id, { assignedUserId: OTHER_ASSIGNEE }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('lets an unrelated edit through while Users is down', async () => {
      // The assignment is not being touched, so there is nothing to confirm.
      usersClient.enrich.mockResolvedValue(unreachable);

      const response = await service.update(existingTask().id, { title: 'Renamed' });

      expect(repo.save).toHaveBeenCalled();
      expect(response.assignedUserStatus).toBe(AssignedUserStatus.UNAVAILABLE);
    });
  });
});
