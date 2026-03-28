import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db/client";
import { redis } from "../lib/redis";
import { headBucket } from "../lib/s3";

export const healthRoutes = new Elysia({ prefix: "/health" })
  .get("/", async ({ set }) => {
    const checks: Record<string, "ok" | "error"> = {};

    await Promise.all([
      db
        .execute(sql`SELECT 1`)
        .then(() => {
          checks.postgres = "ok";
        })
        .catch(() => {
          checks.postgres = "error";
        }),

      redis
        .ping()
        .then(() => {
          checks.redis = "ok";
        })
        .catch(() => {
          checks.redis = "error";
        }),

      headBucket()
        .then(() => {
          checks.s3 = "ok";
        })
        .catch(() => {
          checks.s3 = "error";
        }),
    ]);

    const healthy = Object.values(checks).every((v) => v === "ok");

    if (!healthy) set.status = 503;

    return {
      status: healthy ? "ok" : "degraded",
      checks,
      timestamp: new Date().toISOString(),
    };
  })
  .get("/ready", () => ({ status: "ready" }));
