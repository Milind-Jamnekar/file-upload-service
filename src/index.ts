import { migrate } from "drizzle-orm/postgres-js/migrator";
import { app } from "./app";
import { env } from "./config/env";
import { db } from "./db/client";
import { redis } from "./lib/redis";

async function bootstrap() {
  console.log("[App] Running database migrations...");
  await migrate(db, { migrationsFolder: "./drizzle/migrations" });
  console.log("[App] Migrations complete");

  await redis.ping();
  console.log("[App] Redis connected");

  app.listen(env.PORT);
  console.log(
    `[App] File Upload Service running at http://localhost:${env.PORT}`,
  );
}

bootstrap().catch((err) => {
  console.error("[App] Failed to start:", err);
  process.exit(1);
});
