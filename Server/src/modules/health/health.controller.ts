import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API and database check' })
  async check() {
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new AppException(503, 'DATABASE_UNAVAILABLE', 'Database is not reachable');
    }

    return {
      status: 'ok',
      database: 'up',
      database_latency_ms: Date.now() - startedAt,
      uptime_seconds: Math.round(process.uptime()),
      environment: process.env.NODE_ENV ?? 'development',
      server_time: new Date().toISOString(),
    };
  }
}
