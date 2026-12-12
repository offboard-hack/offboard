import { fileURLToPath } from "node:url";
import { createClient } from "@offboard/db/client";
import {
  defaultOrgId,
  employeeAccess,
  equipment,
  offboardingCases,
  organizations,
} from "@offboard/db/schema";
import { seedDatabase, testSeedFixtures } from "@offboard/db/seed-database";
import { emptyEmployeePlan, type EmployeePlan } from "@offboard/employee";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Elysia } from "elysia";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRepositories } from "../../repositories.js";
import { portalAccess } from "../../shared/access.js";
import type { AccessGranted } from "../../shared/employee-invite.js";
import type { PortalAuth } from "../../shared/portal-auth.js";
import type { FireRules, RuleContext } from "../../shared/rule-dispatch.js";
import type { ChecklistChange } from "./checklist.js";
import { employeeRoutes } from "./routes.js";

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const webOrigin = "http://localhost:5173";
const otherOrgId = "00000000-0000-0000-0000-0000000000c3";

const auth: PortalAuth = {
  handler: async () => new Response(null),
  resolvePrincipal: (headers) =>
    Promise.resolve({
      kind: "authenticated",
      principal: {
        id: "test-member",
        name: "RH",
        email: "rh@example.com",
        role: "admin",
        orgId: headers.get("x-test-org") ?? defaultOrgId,
        orgName: "Test Org",
      },
    }),
};

type Settings = {
  email: string | null;
  plan: EmployeePlan;
  revision: number;
  careerSponsoredUntil?: string | null;
};

describe.skipIf(!url)("employee access settings", () => {
  const db = createClient(url ?? "");
  const repos = createRepositories(db);

  function routes(
    repo = repos.employee,
    granted: AccessGranted = async () => undefined,
    fireRules: FireRules = async () => undefined,
  ) {
    return new Elysia().use(
      employeeRoutes(
        repo,
        portalAccess(auth, webOrigin),
        { resolveEmployee: async () => null },
        webOrigin,
        fireRules,
        async () => "sent",
        granted,
        async () => null,
      ),
    );
  }

  const app = routes();

  function call(caseId: string, orgId: string, body?: Settings, target = app) {
    return target.handle(
      new Request(`http://localhost/employee-access/${caseId}`, {
        method: body === undefined ? "GET" : "PUT",
        headers: { origin: webOrigin, "content-type": "application/json", "x-test-org": orgId },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  }

  async function createCase(orgId: string, deadline: string) {
    const [row] = await db
      .insert(offboardingCases)
      .values({ orgId, name: "Pessoa", role: "Dev", department: "Eng", deadline })
      .returning({ id: offboardingCases.id });

    return row.id;
  }

  async function storedDate(caseId: string) {
    const [row] = await db
      .select({ careerSponsoredUntil: employeeAccess.careerSponsoredUntil })
      .from(employeeAccess)
      .where(eq(employeeAccess.caseId, caseId));

    return row?.careerSponsoredUntil;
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
    await db
      .insert(organizations)
      .values({ id: otherOrgId, name: "Outra", slug: "outra-carreira" })
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it("defaults the career sponsorship to three months after the deadline", async () => {
    const caseId = await createCase(defaultOrgId, "2026-11-30");

    expect(await (await call(caseId, defaultOrgId)).json()).toEqual({
      email: null,
      personalEmail: null,
      plan: emptyEmployeePlan,
      revision: 0,
      careerSponsoredUntil: "2027-02-28",
      careerSponsoredIsDefault: true,
    });
  });

  it("saves, keeps and resets the career sponsorship date", async () => {
    const caseId = await createCase(defaultOrgId, "2027-01-10");
    const base = { email: null, personalEmail: null, plan: emptyEmployeePlan };

    const created = await call(caseId, defaultOrgId, {
      ...base,
      revision: 0,
      careerSponsoredUntil: "2027-06-30",
    });

    expect(created.status).toBe(200);
    expect(await created.json()).toEqual({
      ...base,
      revision: 1,
      careerSponsoredUntil: "2027-06-30",
      careerSponsoredIsDefault: false,
    });

    const kept = await call(caseId, defaultOrgId, { ...base, revision: 1 });

    expect(await kept.json()).toMatchObject({
      revision: 2,
      careerSponsoredUntil: "2027-06-30",
      careerSponsoredIsDefault: false,
    });

    const changed = await call(caseId, defaultOrgId, {
      ...base,
      revision: 2,
      careerSponsoredUntil: "2027-08-01",
    });

    expect(await changed.json()).toMatchObject({ careerSponsoredUntil: "2027-08-01" });

    const reset = await call(caseId, defaultOrgId, {
      ...base,
      revision: 3,
      careerSponsoredUntil: null,
    });

    expect(await reset.json()).toMatchObject({
      revision: 4,
      careerSponsoredUntil: "2027-04-10",
      careerSponsoredIsDefault: true,
    });
    expect(await storedDate(caseId)).toBeNull();
  });

  it("announces the access grant only when HR sets or changes the email", async () => {
    const granted: string[][] = [];

    const target = routes(repos.employee, async (orgId, caseId) => {
      granted.push([orgId, caseId]);
    });

    const caseId = await createCase(defaultOrgId, "2027-01-10");
    const plan = emptyEmployeePlan;

    await call(caseId, defaultOrgId, { email: null, plan, revision: 0 }, target);

    expect(granted).toEqual([]);

    await call(caseId, defaultOrgId, { email: "ana@example.com", plan, revision: 1 }, target);

    expect(granted).toEqual([[defaultOrgId, caseId]]);

    await call(caseId, defaultOrgId, { email: "ana@example.com", plan, revision: 2 }, target);

    expect(granted).toHaveLength(1);

    await call(caseId, defaultOrgId, { email: "bia@example.com", plan, revision: 3 }, target);

    expect(granted).toHaveLength(2);
  });

  it("rejects a career sponsorship date that is not a calendar date", async () => {
    const caseId = await createCase(defaultOrgId, "2027-01-10");

    const response = await call(caseId, defaultOrgId, {
      email: null,
      plan: emptyEmployeePlan,
      revision: 0,
      careerSponsoredUntil: "31/12/2027",
    });

    expect(response.status).toBe(422);
  });

  it("keeps another organization from reading or setting the career sponsorship date", async () => {
    const caseId = await createCase(defaultOrgId, "2027-01-10");
    const settings = { email: null, plan: emptyEmployeePlan };

    await call(caseId, defaultOrgId, {
      ...settings,
      revision: 0,
      careerSponsoredUntil: "2027-05-01",
    });

    expect((await call(caseId, otherOrgId)).status).toBe(404);

    const foreign = [
      await call(caseId, otherOrgId, {
        ...settings,
        revision: 1,
        careerSponsoredUntil: "2099-01-01",
      }),
      await call(caseId, otherOrgId, {
        ...settings,
        revision: 0,
        careerSponsoredUntil: "2099-01-01",
      }),
    ];

    expect(foreign.map((response) => response.status)).toEqual([404, 404]);
    expect(await storedDate(caseId)).toBe("2027-05-01");

    const ownCase = await createCase(otherOrgId, "2027-01-10");

    await call(ownCase, otherOrgId, {
      ...settings,
      revision: 0,
      careerSponsoredUntil: "2099-01-01",
    });

    expect(await storedDate(caseId)).toBe("2027-05-01");
    expect(await storedDate(ownCase)).toBe("2099-01-01");
  });

  it("answers 404 when the case disappears right after saving", async () => {
    const caseId = await createCase(defaultOrgId, "2027-01-10");
    const vanishing = routes({ ...repos.employee, readSettings: async () => null });

    const response = await call(
      caseId,
      defaultOrgId,
      { email: null, plan: emptyEmployeePlan, revision: 0 },
      vanishing,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Case not found" });
  });

  describe("rule dispatch for equipment receipts", () => {
    async function caseWithNotebook() {
      const caseId = await createCase(defaultOrgId, "2027-01-10");

      const [item] = await db
        .insert(equipment)
        .values({
          orgId: defaultOrgId,
          caseId,
          tag: `RC-${caseId}`,
          item: "Notebook",
          returnMethod: "pickup",
          status: "transit",
        })
        .returning({ id: equipment.id, tag: equipment.tag });

      return { caseId, item };
    }

    function receipt(target: ReturnType<typeof routes>, caseId: string, received: boolean) {
      return target.handle(
        new Request(`http://localhost/equipment-returns/${caseId}/receipt`, {
          method: "PATCH",
          headers: { origin: webOrigin, "content-type": "application/json" },
          body: JSON.stringify({ code: `RC-${caseId}`, received }),
        }),
      );
    }

    it("fires equipment.status_changed when a receipt changes the status", async () => {
      const events: (RuleContext & { trigger: string })[] = [];
      const { caseId, item } = await caseWithNotebook();

      const target = routes(repos.employee, undefined, async (trigger, context) => {
        events.push({ trigger, ...context });
      });

      expect(await (await receipt(target, caseId, true)).json()).toEqual({ received: true });
      expect(await (await receipt(target, caseId, true)).json()).toEqual({ received: true });
      expect(await (await receipt(target, caseId, false)).json()).toEqual({ received: false });

      const changed = {
        trigger: "equipment.status_changed",
        orgId: defaultOrgId,
        case: { id: caseId, name: "Pessoa" },
      };

      expect(events).toEqual([
        {
          ...changed,
          equipment: { ...item, item: "Notebook", status: "received", previousStatus: "transit" },
        },
        {
          ...changed,
          equipment: {
            ...item,
            item: "Notebook",
            status: "with_person",
            previousStatus: "received",
          },
        },
      ]);
    });

    it("answers and logs when the equipment rules fail", async () => {
      const logged = vi.spyOn(console, "error");
      const { caseId } = await caseWithNotebook();
      const target = routes(repos.employee, undefined, () => Promise.reject(new Error("down")));

      try {
        const response = await receipt(target, caseId, true);

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ received: true });
        expect(logged.mock.calls).toEqual([
          ["equipment rule dispatch failed", { name: "Error", message: "down" }],
        ]);
      } finally {
        logged.mockRestore();
      }
    });
  });

  describe("rule dispatch for changed tasks", () => {
    const change: ChecklistChange = {
      orgId: defaultOrgId,
      taskId: "00000000-0000-4000-8000-0000000000aa",
      taskTitle: "Conferir equipamentos",
      phase: "d0",
      stepId: "inventory",
      status: "done",
    };

    function confirmReceipt(fireRules: FireRules) {
      const target = routes(
        {
          ...repos.employee,
          updateReceipt: async () => ({ received: true, changes: [change], statusChange: null }),
        },
        undefined,
        fireRules,
      );

      return target.handle(
        new Request(`http://localhost/equipment-returns/${change.taskId}/receipt`, {
          method: "PATCH",
          headers: { origin: webOrigin, "content-type": "application/json" },
          body: JSON.stringify({ code: "NB-1", received: true }),
        }),
      );
    }

    it("runs the task rules before answering", async () => {
      const fired: string[] = [];

      const response = await confirmReceipt(async (trigger, context) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        fired.push(`${trigger} ${context.task?.id} ${context.task?.status}`);
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true });
      expect(fired).toEqual([`task.status_changed ${change.taskId} done`]);
    });

    it("answers and logs when the task rules fail", async () => {
      const logged = vi.spyOn(console, "error");

      try {
        const response = await confirmReceipt(() => Promise.reject(new Error("rules down")));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ received: true });
        expect(logged.mock.calls).toEqual([
          ["task rule dispatch failed", { name: "Error", message: "rules down" }],
        ]);
      } finally {
        logged.mockRestore();
      }
    });
  });
});
