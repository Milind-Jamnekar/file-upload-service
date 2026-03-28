import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db/client";
import { apiKeys } from "../db/schema";
import { redis } from "../lib/redis";

async function resolveApiKey(
  raw: string,
): Promise<{ tenantId: string; userId: string } | null> {
  const keyHash = createHash("sha256").update(raw).digest("hex");
  const cacheKey = `apikey:${keyHash}`;

  // Check Redis cache first (5-minute TTL)
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const [key] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, keyHash), eq(apiKeys.isActive, true)))
    .limit(1);

  if (!key) return null;

  const result = { tenantId: key.tenantId, userId: key.userId };
  await redis.set(cacheKey, JSON.stringify(result), "EX", 300);

  return result;
}

export const authMiddleware = new Elysia({ name: "auth" }).derive(
  { as: "global" },
  async ({ headers, set }) => {
    const authHeader = headers["authorization"] ?? headers["x-api-key"];

    if (!authHeader) {
      set.status = 401;
      throw new Error("Missing authentication");
    }

    const raw = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : authHeader;

    const identity = await resolveApiKey(raw);

    if (!identity) {
      set.status = 401;
      throw new Error("Invalid API key");
    }

    return { tenantId: identity.tenantId, userId: identity.userId };
  },
);
