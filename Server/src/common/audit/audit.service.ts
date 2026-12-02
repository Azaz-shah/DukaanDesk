import { Injectable, Logger } from '@nestjs/common';
import { AuditActorType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditEntry {
  tenantId?: string | null;
  actorType: AuditActorType;
  actorId?: string | null;
  deviceId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  oldData?: Prisma.InputJsonValue | null;
  newData?: Prisma.InputJsonValue | null;
  ip?: string | null;
}

/**
 * Records sensitive actions (staff changes, credential resets, store changes).
 * Audit failures are logged but never break the business operation.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(
    entry: AuditEntry,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    try {
      await tx.auditLog.create({
        data: {
          tenantId: entry.tenantId ?? null,
          actorType: entry.actorType,
          actorId: entry.actorId ?? null,
          deviceId: entry.deviceId ?? null,
          action: entry.action,
          entity: entry.entity ?? null,
          entityId: entry.entityId ?? null,
          oldData: entry.oldData ?? undefined,
          newData: entry.newData ?? undefined,
          ip: entry.ip ?? null,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to write audit log for ${entry.action}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
