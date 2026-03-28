import { createHash } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { env } from "../config/env";
import { db } from "../db/client";
import { fileMetadata, files } from "../db/schema";
import { fileProcessingQueue } from "../lib/queue";
import { auditService } from "./audit.service";
import { quotaService } from "./quota.service";
import { storageService } from "./storage.service";
import { webhookService } from "./webhook.service";

function generateStorageKey(tenantId: string, filename: string) {
  const ext = filename.split(".").pop() ?? "bin";
  const id = crypto.randomUUID();
  return `tenants/${tenantId}/${id}.${ext}`;
}

export const fileService = {
  /**
   * Core upload orchestration:
   * validate → quota check → stream to S3 → dedup check → DB insert → enqueue processing
   */
  async upload(opts: {
    tenantId: string;
    userId: string;
    filename: string;
    contentType: string;
    stream: ReadableStream<Uint8Array>;
    sizeBytes?: number;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const { tenantId, userId, filename, stream, ipAddress, userAgent } = opts;

    // 1. Buffer first 12 bytes for magic byte detection (don't consume entire stream)
    //    We collect all chunks then validate magic bytes from the buffer head.
    const chunks: Uint8Array[] = [];
    let sizeBytes = 0;
    const reader = stream.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      sizeBytes += value.byteLength;
    }

    const buffer = Buffer.concat(chunks);

    // 2. Magic byte validation
    const detected = await fileTypeFromBuffer(buffer);
    // Strip parameters like ";charset=utf-8" before checking whitelist
    const rawContentType = detected?.mime ?? opts.contentType;
    const contentType = rawContentType.split(";")[0].trim();

    if (!env.ALLOWED_MIME_TYPES.includes(contentType)) {
      throw Object.assign(new Error(`File type not allowed: ${contentType}`), {
        status: 415,
      });
    }

    // 3. Size validation
    const maxBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;
    if (sizeBytes > maxBytes) {
      throw Object.assign(new Error(`File too large. Max size: ${env.MAX_FILE_SIZE_MB}MB`), {
        status: 413,
      });
    }

    // 4. Quota check
    const allowed = await quotaService.checkAndReserve(tenantId, sizeBytes);
    if (!allowed) {
      await auditService.log({
        tenantId,
        userId,
        eventType: "quota.exceeded",
        actor: userId,
        ipAddress,
        userAgent,
      });
      throw Object.assign(new Error("Storage quota exceeded"), { status: 429 });
    }

    // 5. Compute SHA-256 for deduplication
    const sha256Hash = createHash("sha256").update(buffer).digest("hex");

    // 6. Deduplication check
    const existing = await db
      .select()
      .from(files)
      .where(
        and(
          eq(files.sha256Hash, sha256Hash),
          eq(files.tenantId, tenantId),
          isNull(files.deletedAt),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      // Release quota reservation since we're reusing existing object
      await quotaService.release(tenantId, sizeBytes);

      await auditService.log({
        tenantId,
        userId,
        fileId: existing[0].id,
        eventType: "file.deduplicated",
        actor: userId,
        ipAddress,
        userAgent,
        payload: { existingFileId: existing[0].id },
      });

      return existing[0];
    }

    // 7. Stream to S3
    const storageKey = generateStorageKey(tenantId, filename);
    const uploadResult = await storageService.streamUpload(
      new ReadableStream({
        start(controller) {
          controller.enqueue(buffer);
          controller.close();
        },
      }),
      storageKey,
      contentType,
    );

    // 8. Insert file record
    const [file] = await db
      .insert(files)
      .values({
        tenantId,
        userId,
        originalName: filename,
        storageKey: uploadResult.storageKey,
        contentType,
        sizeBytes: uploadResult.sizeBytes,
        sha256Hash: uploadResult.sha256Hash,
        status: "pending",
        visibility: "private",
      })
      .returning();

    // 9. Audit log
    await auditService.log({
      tenantId,
      userId,
      fileId: file.id,
      eventType: "file.uploaded",
      actor: userId,
      ipAddress,
      userAgent,
      payload: { filename, sizeBytes, contentType },
    });

    // 10. Enqueue scan job (thumbnail + metadata enqueued by worker after clean scan)
    await fileProcessingQueue.add("scan", {
      fileId: file.id,
      storageKey: file.storageKey,
    });

    // 11. Fire webhook (non-blocking — never delay the upload response)
    webhookService.emit(tenantId, "file.uploaded", {
      fileId: file.id,
      filename,
      sizeBytes,
      contentType,
    }).catch(console.error);

    return file;
  },

  async getFile(fileId: string, tenantId: string) {
    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.tenantId, tenantId), isNull(files.deletedAt)))
      .limit(1);

    return file ?? null;
  },

  async listFiles(tenantId: string, page = 1, limit = 20) {
    const offset = (page - 1) * limit;
    return db
      .select()
      .from(files)
      .where(and(eq(files.tenantId, tenantId), isNull(files.deletedAt)))
      .orderBy(files.createdAt)
      .limit(limit)
      .offset(offset);
  },

  async softDelete(fileId: string, tenantId: string, userId: string) {
    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.tenantId, tenantId), isNull(files.deletedAt)))
      .limit(1);

    if (!file) return null;

    await db.update(files).set({ deletedAt: new Date() }).where(eq(files.id, fileId));

    await quotaService.release(tenantId, file.sizeBytes);

    await auditService.log({
      tenantId,
      userId,
      fileId,
      eventType: "file.deleted",
      actor: userId,
    });

    webhookService.emit(tenantId, "file.deleted", { fileId }).catch(console.error);

    return file;
  },

  async getFileMetadata(fileId: string) {
    const [meta] = await db
      .select()
      .from(fileMetadata)
      .where(eq(fileMetadata.fileId, fileId))
      .limit(1);
    return meta ?? null;
  },
};
