import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { TasksClient } from './tasks.client';

@Module({
  // The timeout is applied per call in TasksClient rather than configured here,
  // so it can be read from configuration alongside the base URL.
  imports: [HttpModule],
  providers: [TasksClient],
  exports: [TasksClient],
})
export class TasksClientModule {}
