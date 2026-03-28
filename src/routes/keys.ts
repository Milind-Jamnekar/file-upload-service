import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db/client";
import { apiKeys } from "../db/schema";
import { authMiddleware } from "../middleware/auth";
import { redis } from "../lib/redis";

export const keysRoutes = new Elysia({ prefix: "/keys" })
  .use(authMiddleware)

  // List all active keys for tenant (never returns raw key value)
  .get("/", async ({ tenantId }) => {
    const rows = await db
      .select({
        id: apiKeys.id,
        name: apiKeys.name,
        isActive: apiKeys.isActive,
        createdAt: apiKeys.createdAt,
        lastUsedAt: apiKeys.lastUsedAt,
      })
      .from(apiKeys)
      .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.isActive, true)))
      .orderBy(apiKeys.createdAt);

    return { data: rows };
  })

  // Create a new API key — raw key shown only once
  .post(
    "/",
    async ({ body, tenantId, userId, set }) => {
      const raw = `fus_${randomBytes(32).toString("hex")}`;
      const keyHash = createHash("sha256").update(raw).digest("hex");

      const [key] = await db
        .insert(apiKeys)
        .values({ tenantId, userId, keyHash, name: body.name })
        .returning({
          id: apiKeys.id,
          name: apiKeys.name,
          createdAt: apiKeys.createdAt,
        });

      set.status = 201;
      return { ...key, key: raw };
    },
    {
      body: t.Object({ name: t.String({ minLength: 1 }) }),
    },
  )

  // Revoke a key
  .delete("/:id", async ({ params, tenantId, set }) => {
    const [key] = await db
      .select()
      .from(apiKeys)
      .where(and(eq(apiKeys.id, params.id), eq(apiKeys.tenantId, tenantId)))
      .limit(1);

    if (!key) {
      set.status = 404;
      return { error: "Key not found" };
    }

    await db.update(apiKeys).set({ isActive: false }).where(eq(apiKeys.id, params.id));

    // Bust Redis cache
    await redis.del(`apikey:${key.keyHash}`);

    return { success: true };
  });
