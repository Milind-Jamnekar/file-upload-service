import { Elysia } from "elysia";
import { env } from "../config/env";
import { redis, slidingWindowScript } from "../lib/redis";

export const rateLimitMiddleware = new Elysia({ name: "ratelimit" }).derive(
  { as: "global" },
  async ({ set, tenantId }: any) => {
    if (!tenantId) return {}; // auth middleware handles missing tenantId

    const now = Date.now();
    const key = `rl:${tenantId}:uploads`;
    const id = `${now}-${Math.random()}`;

    const remaining = await redis.eval(
      slidingWindowScript,
      1,
      key,
      now,
      env.RATE_LIMIT_WINDOW_MS,
      env.RATE_LIMIT_MAX,
      id,
    );

    set.headers["X-RateLimit-Limit"] = env.RATE_LIMIT_MAX.toString();
    set.headers["X-RateLimit-Remaining"] = Math.max(0, Number(remaining)).toString();
    set.headers["X-RateLimit-Reset"] = Math.ceil(
      (now + env.RATE_LIMIT_WINDOW_MS) / 1000,
    ).toString();

    if (Number(remaining) < 0) {
      set.status = 429;
      set.headers["Retry-After"] = Math.ceil(env.RATE_LIMIT_WINDOW_MS / 1000).toString();
      throw new Error("Rate limit exceeded");
    }

    return {};
  },
);
