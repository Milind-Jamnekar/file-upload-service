import { GetObjectCommand } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { env } from "../config/env";
import { db } from "../db/client";
import { fileMetadata, files } from "../db/schema";
import { putObject, s3 } from "../lib/s3";

const THUMB_SIZES = [
  { name: "sm", width: 150, height: 150 },
  { name: "md", width: 400, height: 400 },
  { name: "lg", width: 1200, height: 1200 },
] as const;

export async function thumbnailJob(data: { fileId: string; storageKey: string }) {
  const [file] = await db.select().from(files).where(eq(files.id, data.fileId)).limit(1);

  if (!file) throw new Error(`File not found: ${data.fileId}`);

  // Only process images
  if (!file.contentType.startsWith("image/")) return;

  // Download original from S3
  const obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: data.storageKey }));
  const bodyBytes = await obj.Body!.transformToByteArray();
  const originalBuffer = Buffer.from(bodyBytes);

  const thumbnailKeys: Record<string, string> = {};

  for (const size of THUMB_SIZES) {
    const thumbKey = `thumbs/${file.tenantId}/${file.id}/${size.name}.webp`;

    const thumbBuffer = await sharp(originalBuffer)
      .resize(size.width, size.height, { fit: "cover", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    await putObject(thumbKey, thumbBuffer, "image/webp");
    thumbnailKeys[size.name] = thumbKey;
  }

  // Get image dimensions
  const meta = await sharp(originalBuffer).metadata();

  // Upsert metadata
  const existing = await db
    .select()
    .from(fileMetadata)
    .where(eq(fileMetadata.fileId, data.fileId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(fileMetadata)
      .set({
        thumbnails: thumbnailKeys,
        dimensions: { width: meta.width, height: meta.height },
        updatedAt: new Date(),
      })
      .where(eq(fileMetadata.fileId, data.fileId));
  } else {
    await db.insert(fileMetadata).values({
      fileId: data.fileId,
      thumbnails: thumbnailKeys,
      dimensions: { width: meta.width, height: meta.height },
    });
  }
}
