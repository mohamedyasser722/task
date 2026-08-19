import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UsersClient } from '../users-client/users.client';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly usersClient: UsersClient,
  ) {}

  /**
   * Reports the Users Service as a dependency but never fails because of it.
   * This service is designed to keep serving reads while Users is down, so a
   * health check that went red would be reporting the wrong thing.
   */
  @Get()
  @ApiOperation({ summary: 'Liveness, database connectivity, and Users Service reachability' })
  @ApiOkResponse({ description: 'Service is up. Check the body for dependency state.' })
  async check() {
    const [database, usersService] = await Promise.all([
      this.dataSource
        .query('SELECT 1')
        .then(() => 'up')
        .catch(() => 'down'),
      this.usersClient.ping().then((ok) => (ok ? 'up' : 'down')),
    ]);

    return {
      status: database === 'up' ? 'ok' : 'degraded',
      service: 'tasks-service',
      database,
      usersService,
    };
  }
}
