import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ─── Files ────────────────────────────────────────────────────────────────────

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id").notNull(),
    originalName: text("original_name").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    // pending | ready | infected | failed
    status: text("status").notNull().default("pending"),
    // private | public | shared
    visibility: text("visibility").notNull().default("private"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    deletedAt: timestamp("deleted_at"),
  },
  (t) => [
    index("files_tenant_deleted_idx").on(t.tenantId, t.deletedAt),
    index("files_sha256_idx").on(t.sha256Hash),
    index("files_tenant_created_idx").on(t.tenantId, t.createdAt),
  ],
);

// ─── File Metadata ─────────────────────────────────────────────────────────────

export const fileMetadata = pgTable(
  "file_metadata",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
    exif: jsonb("exif"),
    dimensions: jsonb("dimensions"), // { width, height }
    thumbnails: jsonb("thumbnails"), // { sm: "key", md: "key", lg: "key" }
    durationMs: integer("duration_ms"),
    extra: jsonb("extra"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("file_metadata_file_id_idx").on(t.fileId)],
);

// ─── Upload Sessions (chunked / resumable) ─────────────────────────────────────

export const uploadSessions = pgTable(
  "upload_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id").notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    totalSize: bigint("total_size", { mode: "number" }).notNull(),
    chunkSize: bigint("chunk_size", { mode: "number" }).notNull(),
    totalChunks: integer("total_chunks").notNull(),
    receivedChunks: integer("received_chunks").notNull().default(0),
    chunksEtags: jsonb("chunks_etags").default([]), // [{ index, etag }]
    s3UploadId: text("s3_upload_id"),
    storageKey: text("storage_key").notNull(),
    // active | completed | aborted | expired
    status: text("status").notNull().default("active"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("upload_sessions_tenant_status_idx").on(t.tenantId, t.status),
    index("upload_sessions_expires_idx").on(t.expiresAt),
  ],
);

// ─── Audit Logs (append-only, immutable) ──────────────────────────────────────

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id"),
    fileId: uuid("file_id"),
    eventType: text("event_type").notNull(),
    actor: text("actor").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    payload: jsonb("payload"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("audit_logs_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("audit_logs_file_id_idx").on(t.fileId),
  ],
);

// ─── Webhook Endpoints ─────────────────────────────────────────────────────────

export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: text("tenant_id").notNull(),
    url: text("url").notNull(),
    secret: text("secret").notNull(),
    events: text("events").array().notNull().default(sql`'{}'::text[]`),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("webhook_endpoints_tenant_active_idx").on(t.tenantId, t.isActive)],
);

// ─── Webhook Deliveries ────────────────────────────────────────────────────────

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull(),
    // pending | success | failed
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at"),
    nextRetryAt: timestamp("next_retry_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("webhook_deliveries_endpoint_status_idx").on(t.endpointId, t.status),
    index("webhook_deliveries_next_retry_idx").on(t.nextRetryAt),
  ],
);

// ─── File Shares ───────────────────────────────────────────────────────────────

export const fileShares = pgTable(
  "file_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
    token: text("token").notNull().unique(),
    createdBy: text("created_by").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    maxDownloads: integer("max_downloads"),
    downloadCount: integer("download_count").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("file_shares_token_idx").on(t.token),
    index("file_shares_expires_idx").on(t.expiresAt),
  ],
);

// ─── API Keys ─────────────────────────────────────────────────────────────────

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id").notNull(),
    keyHash: text("key_hash").notNull().unique(), // SHA-256 of the raw key
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    lastUsedAt: timestamp("last_used_at"),
  },
  (t) => [
    uniqueIndex("api_keys_hash_idx").on(t.keyHash),
    index("api_keys_tenant_idx").on(t.tenantId),
  ],
);
