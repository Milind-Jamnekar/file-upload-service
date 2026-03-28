import { desc, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../db/client";
import { auditLogs } from "../db/schema";
import { authMiddleware } from "../middleware/auth";

export const auditRoutes = new Elysia({ prefix: "/audit" })
  .use(authMiddleware)
  .get(
    "/",
    async ({ query, tenantId }) => {
      const page = Math.max(1, Number(query.page ?? 1));
      const limit = Math.min(Number(query.limit ?? 50), 200);
      const offset = (page - 1) * limit;

      const rows = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.tenantId, tenantId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset);

      return { data: rows, page, limit };
    },
    {
      query: t.Object({
        page: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  );
