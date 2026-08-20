import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TaskRecord } from '../tasks-client/task-record';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './user.entity';
import { UsersService } from './users.service';

/**
 * ParseUUIDPipe on every :id is not decoration. Without it a non-uuid path
 * segment reaches Postgres, fails to cast, and surfaces as a 500 - when the
 * honest answer is that the client sent a malformed id, which is a 400.
 */
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new user' })
  @ApiCreatedResponse({ type: User })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiConflictResponse({ description: 'A user with that email already exists' })
  create(@Body() dto: CreateUserDto): Promise<User> {
    return this.users.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all users' })
  @ApiOkResponse({ type: [User] })
  findAll(): Promise<User[]> {
    return this.users.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single user by id' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: User })
  @ApiBadRequestResponse({ description: 'id is not a valid uuid' })
  @ApiNotFoundResponse({ description: 'No user with that id' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<User> {
    return this.users.findOne(id);
  }

  @Get(':id/tasks')
  @ApiOperation({
    summary: 'List the tasks assigned to a user',
    description:
      'Confirms the user exists here, then asks the Tasks Service for their ' +
      'tasks. A bare array, unenriched, exactly as that service returns it. ' +
      'A user with no tasks is an empty list, not a 404. If the Tasks Service ' +
      'cannot be reached the request fails with 503 rather than reporting an ' +
      'empty list, which would be indistinguishable from having no work.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: [TaskRecord] })
  @ApiBadRequestResponse({ description: 'id is not a valid uuid' })
  @ApiNotFoundResponse({
    description: 'No user with that id. The Tasks Service is not called.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The Tasks Service could not be reached, timed out, or failed',
  })
  findTasks(@Param('id', ParseUUIDPipe) id: string): Promise<TaskRecord[]> {
    return this.users.findTasks(id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a user (partial: omitted fields are left alone)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: User })
  @ApiNotFoundResponse({ description: 'No user with that id' })
  @ApiConflictResponse({ description: 'A user with that email already exists' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<User> {
    return this.users.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a user',
    description:
      'Does not cascade into the Tasks Service. Tasks assigned to this user keep ' +
      'a dangling assignment and will report assignedUserStatus NOT_FOUND on read.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'No user with that id' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.users.remove(id);
  }
}
