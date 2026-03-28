import axios from "axios";
import { createHmac } from "crypto";
import { and, eq } from "drizzle-orm";
import { env } from "../config/env";
import { db } from "../db/client";
import { webhookDeliveries, webhookEndpoints } from "../db/schema";

export type WebhookEvent =
  | "file.uploaded"
  | "file.scanned"
  | "file.processed"
  | "file.deleted"
  | "webhook.failed";

export const webhookService = {
  /**
   * Find all active endpoints for this tenant that are subscribed to the event,
   * then attempt delivery with HMAC signing (Stripe-style).
   */
  async emit(tenantId: string, event: WebhookEvent, payload: Record<string, unknown>) {
    const endpoints = await db
      .select()
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.tenantId, tenantId), eq(webhookEndpoints.isActive, true)));

    const subscribed = endpoints.filter(
      (ep) => ep.events.length === 0 || ep.events.includes(event),
    );

    await Promise.allSettled(
      subscribed.map((ep) => this.deliver(ep.id, ep.url, ep.secret, event, payload)),
    );
  },

  async deliver(
    endpointId: string,
    url: string,
    secret: string,
    event: WebhookEvent,
    payload: Record<string, unknown>,
    attempt = 1,
  ) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const body = JSON.stringify({ event, timestamp, data: payload });
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

    const [delivery] = await db
      .insert(webhookDeliveries)
      .values({
        endpointId,
        eventType: event,
        payload: { event, data: payload },
        status: "pending",
        attempts: attempt,
      })
      .returning();

    try {
      await axios.post(url, body, {
        timeout: env.WEBHOOK_TIMEOUT_MS,
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": `t=${timestamp},v1=${signature}`,
          "X-Webhook-Event": event,
        },
      });

      await db
        .update(webhookDeliveries)
        .set({ status: "success", deliveredAt: new Date() })
        .where(eq(webhookDeliveries.id, delivery.id));
    } catch (err) {
      const lastError = err instanceof Error ? err.message : "unknown";

      if (attempt >= env.WEBHOOK_MAX_ATTEMPTS) {
        await db
          .update(webhookDeliveries)
          .set({ status: "failed", lastError })
          .where(eq(webhookDeliveries.id, delivery.id));
      } else {
        const delay = 2 ** attempt * 1000; // exponential backoff
        const nextRetryAt = new Date(Date.now() + delay);
        await db
          .update(webhookDeliveries)
          .set({ lastError, nextRetryAt })
          .where(eq(webhookDeliveries.id, delivery.id));
      }
    }
  },
};
