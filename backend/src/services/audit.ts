import type { AppDatabase } from '../db/index.js';
import { auditLog } from '../db/schema.js';

export interface AuditEntryInput {
  actorUserId: number | null;
  actorUsername: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  oldValue?: unknown;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
}

/**
 * Central append-only audit logger used by all steps.
 * Writes directly to `audit_log` which is protected by SQLite BEFORE UPDATE/DELETE triggers.
 */
export async function logAudit(db: AppDatabase, input: AuditEntryInput): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: input.actorUserId,
    actorUsername: input.actorUsername,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId != null ? String(input.entityId) : null,
    oldValue: input.oldValue !== undefined ? JSON.stringify(input.oldValue) : null,
    newValue: input.newValue !== undefined ? JSON.stringify(input.newValue) : null,
    metadata: input.metadata !== undefined ? JSON.stringify(input.metadata) : null,
    createdAt: new Date().toISOString(),
  });
}
