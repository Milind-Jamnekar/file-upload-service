import { GetObjectCommand } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import exifr from "exifr";
import { env } from "../config/env";
import { db } from "../db/client";
import { fileMetadata, files } from "../db/schema";
import { s3 } from "../lib/s3";

export async function metadataJob(data: { fileId: string; storageKey: string }) {
  const [file] = await db.select().from(files).where(eq(files.id, data.fileId)).limit(1);

  if (!file) throw new Error(`File not found: ${data.fileId}`);

  // Download file from S3
  const obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: data.storageKey }));
  const bodyBytes = await obj.Body!.transformToByteArray();
  const buffer = Buffer.from(bodyBytes);

  let exifData: Record<string, unknown> = {};

  try {
    // exifr handles images gracefully and returns null for unsupported files
    const parsed = await exifr.parse(buffer, {
      gps: true,
      exif: true,
      iptc: true,
      xmp: false, // skip large XMP blobs
    });
    if (parsed) exifData = parsed;
  } catch {
    // Non-EXIF files — just store empty metadata
  }

  // Upsert metadata row
  const existing = await db
    .select()
    .from(fileMetadata)
    .where(eq(fileMetadata.fileId, data.fileId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(fileMetadata)
      .set({ exif: exifData, updatedAt: new Date() })
      .where(eq(fileMetadata.fileId, data.fileId));
  } else {
    await db.insert(fileMetadata).values({
      fileId: data.fileId,
      exif: exifData,
    });
  }
}
