import { Queue } from "bullmq";
import { bullmqRedis } from "./redis";

export const fileProcessingQueue = new Queue("file-processing", {
  connection: bullmqRedis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86_400 },
  },
});

export type ProcessingJobName = "scan" | "thumbnail" | "metadata";
export type ProcessingJobData = { fileId: string; storageKey: string };
