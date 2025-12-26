import { Injectable, Inject } from '@nestjs/common';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

export interface AuditLogEntry {
  userId: string;
  action: string;
  resource: string;
  resourceId?: string;
  details?: Record<string, any>;
  ip?: string;
  userAgent?: string;
  timestamp?: Date;
}

@Injectable()
export class AuditLogService {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  log(entry: AuditLogEntry): void {
    const auditEntry = {
      ...entry,
      timestamp: entry.timestamp || new Date(),
      level: 'audit',
    };

    this.logger.info('Audit Log', auditEntry);
  }

  logUserAction(
    userId: string,
    action: string,
    resource: string,
    resourceId?: string,
    details?: Record<string, any>,
    metadata?: { ip?: string; userAgent?: string },
  ): void {
    this.log({
      userId,
      action,
      resource,
      resourceId,
      details,
      ip: metadata?.ip,
      userAgent: metadata?.userAgent,
    });
  }

  logSecurityEvent(
    event: string,
    details: Record<string, any>,
    metadata?: { ip?: string; userAgent?: string; userId?: string },
  ): void {
    this.log({
      userId: metadata?.userId || 'system',
      action: 'SECURITY_EVENT',
      resource: 'security',
      details: { event, ...details },
      ip: metadata?.ip,
      userAgent: metadata?.userAgent,
    });
  }

  logDataAccess(
    userId: string,
    resource: string,
    resourceId: string,
    action: 'READ' | 'write' | 'delete',
    details?: Record<string, any>,
    metadata?: { ip?: string; userAgent?: string },
  ): void {
    this.log({
      userId,
      action: `DATA_${action.toUpperCase()}`,
      resource,
      resourceId,
      details,
      ip: metadata?.ip,
      userAgent: metadata?.userAgent,
    });
  }
}
