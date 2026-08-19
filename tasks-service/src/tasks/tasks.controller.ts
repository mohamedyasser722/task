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
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateTaskDto } from './dto/create-task.dto';
import { TaskResponseDto } from './dto/task-response.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './task.entity';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a task',
    description:
      'Validates assignedUserId against the Users Service before saving. ' +
      'Returns 404 if that service says the user does not exist, and 503 if it ' +
      'cannot be reached - in which case nothing is written.',
  })
  @ApiCreatedResponse({ type: TaskResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiNotFoundResponse({ description: 'Assigned user not found' })
  @ApiServiceUnavailableResponse({ description: 'Users Service could not be reached' })
  create(@Body() dto: CreateTaskDto): Promise<TaskResponseDto> {
    return this.tasks.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List all tasks',
    description:
      'Not enriched, by design: enriching N tasks would mean N calls to the ' +
      'Users Service. Use GET /tasks/:id for the enriched view.',
  })
  @ApiOkResponse({ type: [Task] })
  findAll(): Promise<Task[]> {
    return this.tasks.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a task, enriched with the assigned user',
    description:
      'Always 200 if the task exists. If the Users Service cannot be reached, ' +
      'assignedUser is null and assignedUserStatus explains why.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiNotFoundResponse({ description: 'No task with that id' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<TaskResponseDto> {
    return this.tasks.findOne(id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update a task (partial: omitted fields are left alone)',
    description:
      'The assigned user is re-validated only when assignedUserId is present ' +
      'and different from the current one.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiNotFoundResponse({ description: 'No task with that id, or assigned user not found' })
  @ApiServiceUnavailableResponse({ description: 'Users Service could not be reached' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasks.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a task' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'No task with that id' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.tasks.remove(id);
  }
}
