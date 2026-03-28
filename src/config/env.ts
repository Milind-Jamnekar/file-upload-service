import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  // Database
  DATABASE_URL: z.string().url(),

  // Redis
  REDIS_URL: z.string().default("redis://localhost:6379"),

  // S3 / MinIO
  S3_ENDPOINT: z.string().url(),
  S3_BUCKET: z.string().default("uploads"),
  S3_ACCESS_KEY: z.string(),
  S3_SECRET_KEY: z.string(),
  S3_REGION: z.string().default("us-east-1"),
  S3_FORCE_PATH_STYLE: z
    .string()
    .default("true")
    .transform((v) => v === "true"),

  // ClamAV
  CLAMD_HOST: z.string().default("localhost"),
  CLAMD_PORT: z.coerce.number().default(3310),

  // Limits
  MAX_FILE_SIZE_MB: z.coerce.number().default(100),
  ALLOWED_MIME_TYPES: z
    .string()
    .default("image/jpeg,image/png,image/webp,image/gif,video/mp4,application/pdf,text/plain")
    .transform((v) => v.split(",")),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().default(100),

  // Quotas (per-tenant defaults)
  DEFAULT_QUOTA_BYTES: z.coerce.number().default(10 * 1024 * 1024 * 1024), // 10 GB
  DEFAULT_QUOTA_FILES: z.coerce.number().default(10_000),

  // Webhooks
  WEBHOOK_TIMEOUT_MS: z.coerce.number().default(5_000),
  WEBHOOK_MAX_ATTEMPTS: z.coerce.number().default(3),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  for (const [field, errors] of Object.entries(parsed.error.flatten().fieldErrors)) {
    console.error(`  ${field}: ${errors?.join(", ")}`);
  }
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export type Env = typeof env;
