import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { authMiddleware } from "./middleware/auth";
import { rateLimitMiddleware } from "./middleware/ratelimit";
import { auditRoutes } from "./routes/audit";
import { fileRoutes } from "./routes/files";
import { healthRoutes } from "./routes/health";
import { keysRoutes } from "./routes/keys";
import { uploadRoutes } from "./routes/upload";
import { webhookRoutes } from "./routes/webhooks";

export const app = new Elysia()
  .use(cors())
  .use(healthRoutes)
  .use(authMiddleware)
  .use(rateLimitMiddleware)
  .use(uploadRoutes)
  .use(fileRoutes)
  .use(auditRoutes)
  .use(keysRoutes)
  .use(webhookRoutes)
  .onError(({ error, set }) => {
    const status = (error as { status?: number }).status ?? 500;
    set.status = status;
    return { error: "message" in error ? (error as Error).message : "Unknown error", status };
  });

export type App = typeof app;
