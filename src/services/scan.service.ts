import net from "net";
import { env } from "../config/env";

export type ScanResult = { clean: true } | { clean: false; threat: string };

/**
 * Scans a buffer using ClamAV's INSTREAM protocol over TCP.
 * Streams bytes to clamd without writing to disk.
 *
 * Protocol:
 *   1. Send "zINSTREAM\0"
 *   2. Send [4-byte big-endian chunk length][chunk bytes] for each chunk
 *   3. Send 4-byte zero to signal end
 *   4. Read response: "stream: OK" or "stream: <malware> FOUND"
 */
export const scanService = {
  async scan(buffer: Buffer): Promise<ScanResult> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection(env.CLAMD_PORT, env.CLAMD_HOST);
      let response = "";

      const timeout = setTimeout(() => {
        socket.destroy();
        reject(new Error("ClamAV scan timed out"));
      }, 30_000);

      socket.on("connect", () => {
        // Send INSTREAM command
        socket.write("zINSTREAM\0");

        // Send file in chunks of 4096 bytes
        const chunkSize = 4096;
        for (let offset = 0; offset < buffer.length; offset += chunkSize) {
          const chunk = buffer.subarray(offset, offset + chunkSize);
          const lenBuf = Buffer.alloc(4);
          lenBuf.writeUInt32BE(chunk.length, 0);
          socket.write(lenBuf);
          socket.write(chunk);
        }

        // Send zero-length chunk to signal end
        const end = Buffer.alloc(4);
        end.writeUInt32BE(0, 0);
        socket.write(end);
      });

      socket.on("data", (data) => {
        response += data.toString();
      });

      socket.on("end", () => {
        clearTimeout(timeout);
        // Strip null bytes — zINSTREAM protocol null-terminates the response
        const line = response.replace(/\0/g, "").trim();

        if (line.includes("OK")) {
          resolve({ clean: true });
        } else {
          // e.g. "stream: Eicar-Test-Signature FOUND"
          const match = line.match(/stream: (.+) FOUND/);
          resolve({ clean: false, threat: match?.[1]?.trim() ?? "unknown" });
        }
      });

      socket.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  },
};
