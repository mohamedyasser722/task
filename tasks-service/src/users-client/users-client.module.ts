import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { UsersClient } from './users.client';

@Module({
  // Timeouts are applied per call in UsersClient rather than configured here,
  // so the read and write paths can be given different treatment.
  imports: [HttpModule],
  providers: [UsersClient],
  exports: [UsersClient],
})
export class UsersClientModule {}
