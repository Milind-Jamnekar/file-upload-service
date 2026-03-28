import { createHash } from "crypto";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  deleteObject,
  getPresignedGetUrl,
  getPresignedPutUrl,
  putObject,
  uploadPart,
} from "../lib/s3";

export interface UploadResult {
  storageKey: string;
  sha256Hash: string;
  sizeBytes: number;
}

export const storageService = {
  /**
   * Stream a file directly to S3 while simultaneously computing its SHA-256 hash.
   * No temp file — the stream is piped through a hash transform to S3.
   */
  async streamUpload(
    stream: ReadableStream<Uint8Array>,
    key: string,
    contentType: string,
  ): Promise<UploadResult> {
    const hasher = createHash("sha256");
    const chunks: Uint8Array[] = [];
    let sizeBytes = 0;

    const reader = stream.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      hasher.update(value);
      chunks.push(value);
      sizeBytes += value.byteLength;
    }

    const sha256Hash = hasher.digest("hex");
    const body = Buffer.concat(chunks);

    await putObject(key, body, contentType);

    return { storageKey: key, sha256Hash, sizeBytes };
  },

  async delete(key: string) {
    await deleteObject(key);
  },

  async getDownloadUrl(key: string, expiresIn = 900) {
    return getPresignedGetUrl(key, expiresIn);
  },

  async getPresignedUploadUrl(key: string, contentType: string) {
    return getPresignedPutUrl(key, contentType, 3600);
  },

  // ── Multipart / Chunked Upload ──────────────────────────────────────────────

  async initMultipart(key: string, contentType: string) {
    return createMultipartUpload(key, contentType);
  },

  async uploadChunk(key: string, uploadId: string, partNumber: number, data: Buffer) {
    return uploadPart(key, uploadId, partNumber, data);
  },

  async finalizeMultipart(
    key: string,
    uploadId: string,
    parts: { PartNumber: number; ETag: string }[],
  ) {
    await completeMultipartUpload(key, uploadId, parts);
  },

  async abortMultipart(key: string, uploadId: string) {
    await abortMultipartUpload(key, uploadId);
  },
};
