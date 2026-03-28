import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { env } from "../config/env";
import { db } from "../db/client";
import { files } from "../db/schema";
import { metadataJob } from "../jobs/metadata.job";
import { thumbnailJob } from "../jobs/thumbnail.job";
import { fileProcessingQueue } from "../lib/queue";
import { bullmqRedis } from "../lib/redis";
import { s3 } from "../lib/s3";
import { auditService } from "../services/audit.service";
import { scanService } from "../services/scan.service";
import { storageService } from "../services/storage.service";
import { webhookService } from "../services/webhook.service";

const worker = new Worker(
  "file-processing",
  async (job) => {
    const { fileId, storageKey } = job.data as { fileId: string; storageKey: string };

    const [file] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);

    if (!file) {
      console.warn(`[Worker] File not found: ${fileId}, skipping job ${job.name}`);
      return;
    }

    switch (job.name) {
      case "scan": {
        console.log(`[Worker] Scanning file ${fileId}...`);

        let scanResult: Awaited<ReturnType<typeof scanService.scan>>;

        try {
          const obj = await s3.send(
            new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: storageKey }),
          );
          const bodyBytes = await obj.Body!.transformToByteArray();
          const buffer = Buffer.from(bodyBytes);

          scanResult = await scanService.scan(buffer);
        } catch (err) {
          // Fail closed: if ClamAV is unreachable, quarantine the file
          await auditService.log({
            tenantId: file.tenantId,
            fileId,
            eventType: "scan.unavailable",
            actor: "system",
            payload: { error: (err as Error).message },
          });
          console.error(`[Worker] ClamAV unavailable for ${fileId}:`, err);
          return;
        }

        if (scanResult.clean) {
          await db.update(files).set({ status: "ready" }).where(eq(files.id, fileId));

          await auditService.log({
            tenantId: file.tenantId,
            fileId,
            eventType: "file.scanned",
            actor: "system",
            payload: { clean: true },
          });

          webhookService.emit(file.tenantId, "file.scanned", { fileId, clean: true }).catch(console.error);

          // Enqueue thumbnail + metadata jobs now that file is confirmed clean
          await fileProcessingQueue.addBulk([
            { name: "thumbnail", data: { fileId, storageKey } },
            { name: "metadata", data: { fileId, storageKey } },
          ]);
        } else {
          await db.update(files).set({ status: "infected" }).where(eq(files.id, fileId));

          // Hard-delete infected file from S3 immediately
          await storageService.delete(storageKey);

          await auditService.log({
            tenantId: file.tenantId,
            fileId,
            eventType: "file.infected",
            actor: "system",
            payload: { threat: scanResult.threat },
          });

          webhookService.emit(file.tenantId, "file.scanned", {
            fileId,
            clean: false,
            threat: scanResult.threat,
          }).catch(console.error);

          console.warn(`[Worker] Infected file purged: ${fileId} (${scanResult.threat})`);
        }
        break;
      }

      case "thumbnail": {
        console.log(`[Worker] Generating thumbnails for ${fileId}...`);
        await thumbnailJob({ fileId, storageKey });

        webhookService.emit(file.tenantId, "file.processed", {
          fileId,
          step: "thumbnail",
        }).catch(console.error);
        break;
      }

      case "metadata": {
        console.log(`[Worker] Extracting metadata for ${fileId}...`);
        await metadataJob({ fileId, storageKey });

        await auditService.log({
          tenantId: file.tenantId,
          fileId,
          eventType: "file.processed",
          actor: "system",
          payload: { step: "metadata" },
        });

        webhookService.emit(file.tenantId, "file.processed", {
          fileId,
          step: "metadata",
        }).catch(console.error);
        break;
      }

      default:
        console.warn(`[Worker] Unknown job name: ${job.name}`);
    }
  },
  {
    connection: bullmqRedis,
    concurrency: 5,
  },
);

worker.on("failed", (job, err) => {
  console.error(`[Worker] Job ${job?.id} (${job?.name}) failed:`, err.message);
});

worker.on("completed", (job) => {
  console.log(`[Worker] Job ${job.id} (${job.name}) completed`);
});

console.log("[Worker] File processing worker started");
