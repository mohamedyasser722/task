import { Module } from '@nestjs/common';
import { UsersClientModule } from '../users-client/users-client.module';
import { HealthController } from './health.controller';

@Module({
  imports: [UsersClientModule],
  controllers: [HealthController],
})
export class HealthModule {}
