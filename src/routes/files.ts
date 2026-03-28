import crypto from "crypto";
import { and, eq, gt } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db/client";
import { fileShares } from "../db/schema";
import { authMiddleware } from "../middleware/auth";
import { auditService } from "../services/audit.service";
import { fileService } from "../services/file.service";
import { storageService } from "../services/storage.service";

export const fileRoutes = new Elysia({ prefix: "/files" })
  .use(authMiddleware)

  // ── List Files ─────────────────────────────────────────────────────────────
  .get(
    "/",
    async ({ query, tenantId }) => {
      const page = Number(query.page ?? 1);
      const limit = Math.min(Number(query.limit ?? 20), 100);
      const results = await fileService.listFiles(tenantId, page, limit);
      return { data: results, page, limit };
    },
    {
      query: t.Object({
        page: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  )

  // ── Get File ───────────────────────────────────────────────────────────────
  .get("/:id", async ({ params, tenantId, userId, request, set }) => {
    const file = await fileService.getFile(params.id, tenantId);

    if (!file) {
      set.status = 404;
      return { error: "File not found" };
    }

    auditService.log({
      tenantId,
      userId,
      fileId: file.id,
      eventType: "file.accessed",
      actor: userId,
      ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
      userAgent: request.headers.get("user-agent") ?? undefined,
    }).catch(console.error);

    const meta = await fileService.getFileMetadata(file.id);
    let downloadUrl: string | null = null;

    if (file.status === "ready") {
      if (file.visibility === "public" || file.userId === userId) {
        const ttl = file.visibility === "public" ? 86400 : 900;
        downloadUrl = await storageService.getDownloadUrl(file.storageKey, ttl);
      }
    }

    return { ...file, metadata: meta, downloadUrl };
  })

  // ── Delete File ────────────────────────────────────────────────────────────
  .delete("/:id", async ({ params, tenantId, userId, set }) => {
    const deleted = await fileService.softDelete(params.id, tenantId, userId);

    if (!deleted) {
      set.status = 404;
      return { error: "File not found" };
    }

    return { success: true, fileId: params.id };
  })

  // ── Create Share Link ──────────────────────────────────────────────────────
  .post(
    "/:id/share",
    async ({ params, body, tenantId, userId, set }) => {
      const file = await fileService.getFile(params.id, tenantId);

      if (!file) {
        set.status = 404;
        return { error: "File not found" };
      }

      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + (body.ttlSeconds ?? 3600) * 1000);

      const [share] = await db
        .insert(fileShares)
        .values({
          fileId: file.id,
          token,
          createdBy: userId,
          expiresAt,
          maxDownloads: body.maxDownloads ?? null,
        })
        .returning();

      auditService.log({
        tenantId,
        userId,
        fileId: file.id,
        eventType: "share.created",
        actor: userId,
        payload: { token, expiresAt, maxDownloads: body.maxDownloads },
      }).catch(console.error);

      set.status = 201;
      return {
        shareToken: share.token,
        shareUrl: `/files/share/${share.token}`,
        expiresAt: share.expiresAt,
      };
    },
    {
      body: t.Object({
        ttlSeconds: t.Optional(t.Number()),
        maxDownloads: t.Optional(t.Number()),
      }),
    },
  )

  // ── Access Shared File ─────────────────────────────────────────────────────
  .get("/share/:token", async ({ params, set }) => {
    const [share] = await db
      .select()
      .from(fileShares)
      .where(and(eq(fileShares.token, params.token), gt(fileShares.expiresAt, new Date())))
      .limit(1);

    if (!share) {
      set.status = 404;
      return { error: "Share link not found or expired" };
    }

    if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
      set.status = 410;
      return { error: "Download limit reached" };
    }

    await db
      .update(fileShares)
      .set({ downloadCount: share.downloadCount + 1 })
      .where(eq(fileShares.id, share.id));

    const [file] = (await db.query.files.findMany({
      where: (f, { eq: eqFn }) => eqFn(f.id, share.fileId),
      limit: 1,
    })) as any[];

    const downloadUrl = await storageService.getDownloadUrl(file.storageKey, 900);

    return { downloadUrl, filename: file.originalName };
  })

  // ── Quota Usage ────────────────────────────────────────────────────────────
  .get("/quota/usage", async ({ tenantId }) => {
    const { quotaService } = await import("../services/quota.service");
    return quotaService.getUsage(tenantId);
  });
