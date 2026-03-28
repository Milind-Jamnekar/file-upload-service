import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db/client";
import { webhookDeliveries, webhookEndpoints } from "../db/schema";
import { authMiddleware } from "../middleware/auth";

const WEBHOOK_EVENTS = ["file.uploaded", "file.scanned", "file.processed", "file.deleted"];

export const webhookRoutes = new Elysia({ prefix: "/webhooks" })
  .use(authMiddleware)

  // List endpoints (secret never exposed after creation)
  .get("/", async ({ tenantId }) => {
    const rows = await db
      .select()
      .from(webhookEndpoints)
      .where(eq(webhookEndpoints.tenantId, tenantId))
      .orderBy(webhookEndpoints.createdAt);

    return { data: rows.map(({ secret: _s, ...ep }) => ep) };
  })

  // Create endpoint (secret returned only on creation)
  .post(
    "/",
    async ({ body, tenantId, set }) => {
      const secret = `whsec_${randomBytes(24).toString("hex")}`;

      const [ep] = await db
        .insert(webhookEndpoints)
        .values({ tenantId, url: body.url, secret, events: body.events ?? [], isActive: true })
        .returning();

      set.status = 201;
      return { ...ep };
    },
    {
      body: t.Object({
        url: t.String({ format: "uri" }),
        events: t.Optional(t.Array(t.String())),
      }),
    },
  )

  // Delete endpoint
  .delete("/:id", async ({ params, tenantId, set }) => {
    const [ep] = await db
      .select()
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.id, params.id), eq(webhookEndpoints.tenantId, tenantId)))
      .limit(1);

    if (!ep) {
      set.status = 404;
      return { error: "Webhook not found" };
    }

    await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, params.id));
    return { success: true };
  })

  // Recent deliveries for an endpoint
  .get("/:id/deliveries", async ({ params, tenantId, set }) => {
    const [ep] = await db
      .select()
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.id, params.id), eq(webhookEndpoints.tenantId, tenantId)))
      .limit(1);

    if (!ep) {
      set.status = 404;
      return { error: "Webhook not found" };
    }

    const deliveries = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.endpointId, params.id))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(50);

    return { data: deliveries };
  })

  // Available event types
  .get("/events", () => ({ data: WEBHOOK_EVENTS }));
