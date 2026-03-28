import { and, eq, isNull, sql } from "drizzle-orm";
import { env } from "../config/env";
import { db } from "../db/client";
import { files } from "../db/schema";
import { quotaCheckScript, redis } from "../lib/redis";

export const quotaService = {
  /**
   * Atomically check and reserve quota before accepting an upload.
   * Uses Redis for fast pre-upload gate — DB is the source of truth for display.
   */
  async checkAndReserve(tenantId: string, sizeBytes: number): Promise<boolean> {
    const bytesKey = `quota:${tenantId}:bytes`;
    const countKey = `quota:${tenantId}:count`;

    // Sync Redis from DB if keys are missing (e.g. after Redis restart)
    const [rBytes, rCount] = await Promise.all([
      redis.get(bytesKey),
      redis.get(countKey),
    ]);

    if (rBytes === null || rCount === null) {
      await this.syncFromDb(tenantId);
    }

    const [bytesOk, countOk] = await Promise.all([
      redis.eval(quotaCheckScript, 1, bytesKey, env.DEFAULT_QUOTA_BYTES, sizeBytes),
      redis.eval(quotaCheckScript, 1, countKey, env.DEFAULT_QUOTA_FILES, 1),
    ]);

    return bytesOk === 1 && countOk === 1;
  },

  async release(tenantId: string, sizeBytes: number) {
    const bytesKey = `quota:${tenantId}:bytes`;
    const countKey = `quota:${tenantId}:count`;
    await Promise.all([
      redis.decrby(bytesKey, sizeBytes),
      redis.decr(countKey),
    ]);
  },

  /** Sync Redis quota cache from DB (called on cache miss or after restart) */
  async syncFromDb(tenantId: string) {
    const [result] = await db
      .select({
        bytesUsed: sql<string>`COALESCE(SUM(size_bytes), 0)`,
        filesUsed: sql<string>`COUNT(*)`,
      })
      .from(files)
      .where(and(eq(files.tenantId, tenantId), isNull(files.deletedAt)));

    const bytesKey = `quota:${tenantId}:bytes`;
    const countKey = `quota:${tenantId}:count`;

    await Promise.all([
      redis.set(bytesKey, result?.bytesUsed ?? "0"),
      redis.set(countKey, result?.filesUsed ?? "0"),
    ]);
  },

  /** Always computed from DB — Redis is only for pre-upload gating */
  async getUsage(tenantId: string) {
    const [result] = await db
      .select({
        bytesUsed: sql<string>`COALESCE(SUM(size_bytes), 0)`,
        filesUsed: sql<string>`COUNT(*)`,
      })
      .from(files)
      .where(and(eq(files.tenantId, tenantId), isNull(files.deletedAt)));

    return {
      bytesUsed: Number(result?.bytesUsed ?? 0),
      filesUsed: Number(result?.filesUsed ?? 0),
      bytesLimit: env.DEFAULT_QUOTA_BYTES,
      filesLimit: env.DEFAULT_QUOTA_FILES,
    };
  },
};
