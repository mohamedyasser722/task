import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersClientModule } from '../users-client/users-client.module';
import { Task } from './task.entity';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({
  imports: [TypeOrmModule.forFeature([Task]), UsersClientModule],
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
