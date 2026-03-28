import crypto from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db/client";
import { files, uploadSessions } from "../db/schema";
import { fileProcessingQueue } from "../lib/queue";
import { authMiddleware } from "../middleware/auth";
import { auditService } from "../services/audit.service";
import { fileService } from "../services/file.service";
import { storageService } from "../services/storage.service";
import { webhookService } from "../services/webhook.service";

export const uploadRoutes = new Elysia({ prefix: "/upload" })
  .use(authMiddleware)

  // ── Single File Upload ─────────────────────────────────────────────────────
  .post(
    "/",
    async ({ body, tenantId, userId, request, set }) => {
      const file = body.file;

      const result = await fileService.upload({
        tenantId,
        userId,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        stream: file.stream(),
        ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
        userAgent: request.headers.get("user-agent") ?? undefined,
      });

      set.status = 202;
      return {
        fileId: result.id,
        status: result.status,
        message: "File accepted. Scan and processing in progress.",
      };
    },
    {
      body: t.Object({ file: t.File() }),
    },
  )

  // ── Chunked Upload: Init ───────────────────────────────────────────────────
  .post(
    "/chunked/init",
    async ({ body, tenantId, userId, set }) => {
      const { filename, contentType, totalSize, chunkSize } = body;
      const totalChunks = Math.ceil(totalSize / chunkSize);
      const storageKey = `tenants/${tenantId}/${crypto.randomUUID()}.${filename.split(".").pop() ?? "bin"}`;

      const s3UploadId = await storageService.initMultipart(storageKey, contentType);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const [session] = await db
        .insert(uploadSessions)
        .values({
          tenantId,
          userId,
          originalName: filename,
          contentType,
          totalSize,
          chunkSize,
          totalChunks,
          storageKey,
          s3UploadId,
          expiresAt,
        })
        .returning();

      set.status = 201;
      return { uploadId: session.id, totalChunks, storageKey, expiresAt };
    },
    {
      body: t.Object({
        filename: t.String(),
        contentType: t.String(),
        totalSize: t.Number(),
        chunkSize: t.Number(),
      }),
    },
  )

  // ── Chunked Upload: Upload Part ────────────────────────────────────────────
  .put(
    "/chunked/:uploadId/chunk/:chunkIndex",
    async ({ params, body, tenantId, set }) => {
      const { uploadId, chunkIndex } = params;
      const partNumber = Number(chunkIndex) + 1;

      const [session] = await db
        .select()
        .from(uploadSessions)
        .where(
          and(
            eq(uploadSessions.id, uploadId),
            eq(uploadSessions.tenantId, tenantId),
            eq(uploadSessions.status, "active"),
          ),
        )
        .limit(1);

      if (!session) {
        set.status = 404;
        return { error: "Upload session not found or expired" };
      }

      if (new Date() > session.expiresAt) {
        set.status = 410;
        return { error: "Upload session expired" };
      }

      const chunkBuffer = Buffer.from(await body.chunk.arrayBuffer());
      const etag = await storageService.uploadChunk(
        session.storageKey,
        session.s3UploadId!,
        partNumber,
        chunkBuffer,
      );

      const [updated] = await db
        .update(uploadSessions)
        .set({
          receivedChunks: sql`${uploadSessions.receivedChunks} + 1`,
          chunksEtags: sql`${uploadSessions.chunksEtags} || ${JSON.stringify([{ PartNumber: partNumber, ETag: etag }])}::jsonb`,
        })
        .where(eq(uploadSessions.id, uploadId))
        .returning({ receivedChunks: uploadSessions.receivedChunks });

      return {
        chunkIndex: Number(chunkIndex),
        received: updated.receivedChunks,
        total: session.totalChunks,
      };
    },
    {
      body: t.Object({ chunk: t.File() }),
    },
  )

  // ── Chunked Upload: Complete ───────────────────────────────────────────────
  //
  // sha256Hash is computed by the client over the full file bytes before
  // upload begins. This is the correct value for deduplication — the server
  // cannot cheaply recompute it without re-downloading from S3.
  .post(
    "/chunked/:uploadId/complete",
    async ({ params, body, tenantId, set }) => {
      const { uploadId } = params;

      const [session] = await db
        .select()
        .from(uploadSessions)
        .where(
          and(
            eq(uploadSessions.id, uploadId),
            eq(uploadSessions.tenantId, tenantId),
            eq(uploadSessions.status, "active"),
          ),
        )
        .limit(1);

      if (!session) {
        set.status = 404;
        return { error: "Upload session not found" };
      }

      if (session.receivedChunks < session.totalChunks) {
        set.status = 422;
        return {
          error: `Incomplete upload. Received ${session.receivedChunks}/${session.totalChunks} chunks.`,
        };
      }

      const parts = ((session.chunksEtags as Array<{ PartNumber: number; ETag: string }>) ?? [])
        .sort((a, b) => a.PartNumber - b.PartNumber);

      await storageService.finalizeMultipart(session.storageKey, session.s3UploadId!, parts);

      await db
        .update(uploadSessions)
        .set({ status: "completed" })
        .where(eq(uploadSessions.id, uploadId));

      const sha256Hash = body.sha256Hash;

      // Dedup: check if this exact content already exists for this tenant
      const existing = await db
        .select()
        .from(files)
        .where(and(eq(files.sha256Hash, sha256Hash), eq(files.tenantId, tenantId)))
        .limit(1);

      if (existing.length > 0) {
        set.status = 200;
        return { fileId: existing[0].id, status: existing[0].status, deduplicated: true };
      }

      const [file] = await db
        .insert(files)
        .values({
          tenantId: session.tenantId,
          userId: session.userId,
          originalName: session.originalName,
          storageKey: session.storageKey,
          contentType: session.contentType,
          sizeBytes: session.totalSize,
          sha256Hash,
          status: "pending",
          visibility: "private",
        })
        .returning();

      await fileProcessingQueue.add("scan", {
        fileId: file.id,
        storageKey: file.storageKey,
      });

      auditService.log({
        tenantId: session.tenantId,
        userId: session.userId,
        fileId: file.id,
        eventType: "file.uploaded",
        actor: session.userId,
        payload: { filename: session.originalName, sizeBytes: session.totalSize, chunked: true },
      }).catch(console.error);

      webhookService.emit(session.tenantId, "file.uploaded", {
        fileId: file.id,
        filename: session.originalName,
        sizeBytes: session.totalSize,
      }).catch(console.error);

      set.status = 201;
      return {
        fileId: file.id,
        status: "pending",
        message: "Chunked upload complete. File is being scanned and processed.",
      };
    },
    {
      body: t.Object({
        sha256Hash: t.String({ minLength: 64, maxLength: 64 }),
      }),
    },
  )

  // ── Presigned URL Upload ───────────────────────────────────────────────────
  .post(
    "/presign",
    async ({ body, tenantId, set }) => {
      const { filename, contentType } = body;
      const key = `tenants/${tenantId}/${crypto.randomUUID()}.${filename.split(".").pop() ?? "bin"}`;
      const uploadUrl = await storageService.getPresignedUploadUrl(key, contentType);

      set.status = 201;
      return { uploadUrl, storageKey: key, expiresIn: 3600, confirmUrl: "/upload/presign/confirm" };
    },
    {
      body: t.Object({
        filename: t.String(),
        contentType: t.String(),
      }),
    },
  );
