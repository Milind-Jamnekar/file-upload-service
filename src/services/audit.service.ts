import { db } from "../db/client";
import { auditLogs } from "../db/schema";

export type AuditEvent =
  | "file.upload.started"
  | "file.uploaded"
  | "file.deduplicated"
  | "file.scanned"
  | "file.infected"
  | "file.processed"
  | "file.deleted"
  | "file.accessed"
  | "share.created"
  | "share.accessed"
  | "quota.exceeded"
  | "scan.unavailable";

export const auditService = {
  /**
   * Append-only. Never updates or deletes audit records.
   */
  async log(opts: {
    tenantId: string;
    userId?: string;
    fileId?: string;
    eventType: AuditEvent;
    actor: string;
    ipAddress?: string;
    userAgent?: string;
    payload?: Record<string, unknown>;
  }) {
    await db.insert(auditLogs).values({
      tenantId: opts.tenantId,
      userId: opts.userId,
      fileId: opts.fileId,
      eventType: opts.eventType,
      actor: opts.actor,
      ipAddress: opts.ipAddress,
      userAgent: opts.userAgent,
      payload: opts.payload ?? {},
    });
  },
};
