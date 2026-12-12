import { fileURLToPath } from "node:url";
import { createClient } from "@offboard/db/client";
import { defaultOrgId, tasks } from "@offboard/db/schema";
import { seedDatabase, testSeedFixtures } from "@offboard/db/seed-database";
import { and, eq, isNotNull } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Elysia } from "elysia";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRepositories } from "../../repositories.js";
import { portalAccess } from "../../shared/access.js";
import type { PortalAuth } from "../../shared/portal-auth.js";
import type { FireRules } from "../../shared/rule-dispatch.js";
import { offboardingsRoutes } from "./routes.js";

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const webOrigin = "http://localhost:5173";
const webhookSecret = "test-webhook-secret";

const auth: PortalAuth = {
  handler: async () => new Response(null),
  resolvePrincipal: () =>
    Promise.resolve({
      kind: "authenticated",
      principal: {
        id: "test-member",
        name: "RH",
        email: "rh@example.com",
        role: "admin",
        orgId: defaultOrgId,
        orgName: "Test Org",
      },
    }),
};

const statusChange = (taskId: string) =>
  new Request(`http://localhost/tasks/${taskId}/status`, {
    method: "PATCH",
    headers: { origin: webOrigin, "content-type": "application/json" },
    body: JSON.stringify({ status: "done" }),
  });

const inboundWebhook = (taskId: string) =>
  new Request(`http://localhost/webhooks/inbound/${taskId}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${webhookSecret}` },
    body: JSON.stringify({ event: "delivered" }),
  });

const requests: [string, (taskId: string) => Request][] = [
  ["a task status change", statusChange],
  ["an inbound webhook", inboundWebhook],
];

describe.skipIf(!url)("offboarding task rule dispatch", () => {
  const db = createClient(url ?? "");
  const repos = createRepositories(db);

  function routes(fireRules: FireRules) {
    return new Elysia().use(
      offboardingsRoutes(
        repos.offboardings,
        portalAccess(auth, webOrigin),
        async () => ({ steps: [] }),
        undefined,
        webhookSecret,
        async () => "sent",
        async () => false,
        fireRules,
        async () => ({ checked: 0, delivered: [] }),
      ),
    );
  }

  async function phasedTaskId() {
    const [task] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.orgId, defaultOrgId), isNotNull(tasks.phase), eq(tasks.status, "todo")))
      .limit(1);

    return task.id;
  }

  beforeAll(async () => {
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../../packages/db/drizzle", import.meta.url),
      ),
    });
  });

  beforeEach(async () => {
    await seedDatabase(db, testSeedFixtures);
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it.each(requests)("runs the task rules before answering %s", async (_name, request) => {
    const fired: string[] = [];
    const taskId = await phasedTaskId();

    const app = routes(async (trigger, context) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      fired.push(`${trigger} ${context.task?.id} ${context.task?.status}`);
    });

    const response = await app.handle(request(taskId));

    expect(response.status).toBe(200);
    expect(fired).toEqual([`task.status_changed ${taskId} done`]);
  });

  it.each(requests)("answers %s and logs when the task rules fail", async (_name, request) => {
    const logged = vi.spyOn(console, "error");
    const taskId = await phasedTaskId();
    const app = routes(() => Promise.reject(new Error("rules down")));

    try {
      const response = await app.handle(request(taskId));

      expect(response.status).toBe(200);
      expect(logged.mock.calls).toEqual([
        ["task rule dispatch failed", { name: "Error", message: "rules down" }],
      ]);
    } finally {
      logged.mockRestore();
    }
  });
});
