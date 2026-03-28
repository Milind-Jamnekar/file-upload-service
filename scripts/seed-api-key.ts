/**
 * Run: bun run scripts/seed-api-key.ts
 * Creates a test API key for local development.
 */
import { createHash, randomBytes } from "crypto";
import postgres from "postgres";

const DATABASE_URL = process.env.DATABASE_URL!;
const sql = postgres(DATABASE_URL);

const rawKey = `fus_${randomBytes(24).toString("hex")}`;
const keyHash = createHash("sha256").update(rawKey).digest("hex");

await sql`
  INSERT INTO api_keys (tenant_id, user_id, key_hash, name)
  VALUES ('tenant_dev', 'user_dev', ${keyHash}, 'Dev Key')
  ON CONFLICT (key_hash) DO NOTHING
`;

console.log("\n✅ API key created:");
console.log(`   Key:       ${rawKey}`);
console.log(`   Tenant ID: tenant_dev`);
console.log(`   User ID:   user_dev`);
console.log("\nUse this header in requests:");
console.log(`   X-API-Key: ${rawKey}\n`);

await sql.end();
