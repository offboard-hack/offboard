import { demoOrgId } from "@offboard/access";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createClient } from "@offboard/db/client";
import type { RuleAction, RuleTrigger } from "@offboard/db/schema";
import {
  automationRules,
  defaultOrgId,
  equipment,
  offboardingCases,
  organizations,
  tasks,
} from "@offboard/db/schema";
import { seedDatabase, testSeedFixtures } from "@offboard/db/seed-database";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createRepositories } from "../../repositories.js";
import { parseAnyUrl, parsePublicUrl } from "../../shared/public-url.js";
import {
  executeRule,
  fireRulesForTrigger,
  matchesConditions,
  MAX_CHAIN_DEPTH,
  renderTemplate,
  MAX_SCHEDULED_RULES_PER_ORG_RUN,
  runScheduledRules,
  type EngineRepos,
  type Rule,
  type RuleContext,
  type RuleEmail,
} from "./engine.ts";

const url = process.env.TEST_DATABASE_URL;

type Received = { method: string; url: string; body: string; authorization?: string };

const otherOrgId = "00000000-0000-0000-0000-0000000000a2";
const missingId = "00000000-0000-4000-8000-000000000000";

function rule(
  actions: RuleAction[],
  conditions: Rule["conditions"] = {},
  trigger: RuleTrigger = "correios.delivered",
) {
  return { id: "rule-1", name: "Rule", trigger, conditions, actions } satisfies Rule;
}

describe.skipIf(!url)("automation rules engine", () => {
  const db = createClient(url ?? "");
  const repos = createRepositories(db);

  const received: Received[] = [];
  let serverUrl = "";
  let correiosChecks: string[] = [];
  let tokenOrgs: string[] = [];
  let emailOn = true;
  let emailQuotaLeft = Number.POSITIVE_INFINITY;
  let emails: RuleEmail[] = [];

  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });

    req.on("end", () => {
      received.push({
        method: req.method ?? "",
        url: req.url ?? "",
        body,
        authorization: req.headers.authorization,
      });

      if (req.url === "/fail") {
        res.writeHead(500);
        res.end("error");

        return;
      }

      if (req.url === "/chat.postMessage") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, channel: "C1", ts: "1.1" }));

        return;
      }

      if (req.url === "/slack-error/chat.postMessage") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "channel_not_found" }));

        return;
      }

      res.writeHead(200);
      res.end("ok");
    });
  });

  const engine = {
    automationRules: {
      getEnabledRulesByTrigger: (orgId, trigger) =>
        db
          .select()
          .from(automationRules)
          .where(
            and(
              eq(automationRules.orgId, orgId),
              eq(automationRules.trigger, trigger),
              eq(automationRules.enabled, true),
            ),
          ),
      getAllCronRules: () =>
        db
          .select()
          .from(automationRules)
          .where(
            and(eq(automationRules.trigger, "schedule.cron"), eq(automationRules.enabled, true)),
          ),
    },
    offboardings: repos.offboardings,
    equipment: {
      updateEquipmentStatus: repos.equipment.updateEquipmentStatus,
      areAllCaseEquipmentReceived: async (orgId, caseId) => {
        const rows = await db
          .select({ status: equipment.status })
          .from(equipment)
          .where(and(eq(equipment.orgId, orgId), eq(equipment.caseId, caseId)));

        return rows.length > 0 && rows.every((row) => row.status === "received");
      },
    },
    runCorreiosCheck: async (orgId) => {
      correiosChecks.push(orgId);

      return "checked";
    },
    slack: {
      apiUrl: "",
      readToken: async (orgId) => {
        tokenOrgs.push(orgId);

        return undefined;
      },
    },
    emailEnabled: async () => emailOn,
    isOrgRecipient: async (_orgId, email) => !email.startsWith("stranger@"),
    takeEmailQuota: async () => emailQuotaLeft-- > 0,
    sendEmail: async (message) => {
      if (message.to === "fail@example.com") throw new Error("Invalid recipient");

      emails.push(message);
    },
    parseOutboundUrl: parseAnyUrl,
  } satisfies EngineRepos;

  const bare: EngineRepos = { ...engine, runCorreiosCheck: undefined };

  function withSlackToken(apiPath = "/") {
    return {
      ...engine,
      slack: {
        apiUrl: `${serverUrl}${apiPath}`,
        readToken: async (orgId) => {
          tokenOrgs.push(orgId);

          return "xoxb-org";
        },
      },
    } satisfies EngineRepos;
  }

  let context: RuleContext = { orgId: defaultOrgId };
  let equipmentId = "";
  let taskId = "";
  let caseId = "";

  async function equipmentStatus() {
    const [row] = await db
      .select({ status: equipment.status })
      .from(equipment)
      .where(eq(equipment.id, equipmentId));

    return row.status;
  }

  async function taskStatus() {
    const [row] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));

    return row.status;
  }

  async function addRule(
    trigger: RuleTrigger,
    actions: RuleAction[],
    conditions: Record<string, string> = {},
    orgId = defaultOrgId,
    enabled = true,
  ) {
    const [row] = await db
      .insert(automationRules)
      .values({
        orgId,
        name: `${trigger}-${actions.length}`,
        trigger,
        conditions,
        actions,
        enabled,
      })
      .returning();

    return row;
  }

  beforeAll(async () => {
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../../packages/db/drizzle", import.meta.url),
      ),
    });

    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();

        serverUrl = `http://127.0.0.1:${addr != null && addr instanceof Object ? addr.port : 0}`;
        engine.slack.apiUrl = `${serverUrl}/`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    server.close();
    await db.delete(automationRules);
    await db.delete(organizations).where(eq(organizations.id, otherOrgId));
    await db.$client.end();
  });

  beforeEach(async () => {
    await seedDatabase(db, testSeedFixtures);
    await db.delete(automationRules);
    await db
      .insert(organizations)
      .values({ id: otherOrgId, name: "Other", slug: "other-org" })
      .onConflictDoNothing();

    received.length = 0;
    correiosChecks = [];
    tokenOrgs = [];
    emailOn = true;
    emailQuotaLeft = Number.POSITIVE_INFINITY;
    emails = [];
    engine.slack.apiUrl = `${serverUrl}/`;

    const [task] = await db.select().from(tasks).limit(1);
    const [item] = await db.select().from(equipment).limit(1);
    const [kase] = await db.select().from(offboardingCases).limit(1);

    taskId = task.id;
    equipmentId = item.id;
    caseId = kase.id;

    await db.update(tasks).set({ status: "todo" }).where(eq(tasks.id, taskId));
    await db.update(equipment).set({ status: "transit" }).where(eq(equipment.id, equipmentId));

    context = {
      orgId: defaultOrgId,
      task: { id: taskId, title: "Bloquear acessos", status: "todo", phase: "d0" },
      equipment: { id: equipmentId, tag: "NB-1", item: "Notebook", status: "transit" },
      case: { id: caseId, name: "Marina Lopes" },
    };
  });

  it("fires matching rules for a trigger", async () => {
    const created = await addRule("correios.delivered", [
      { type: "webhook", url: `${serverUrl}/hook` },
    ]);

    const results = await fireRulesForTrigger("correios.delivered", context, engine);

    expect(results).toEqual([{ ruleId: created.id, matched: true, errors: [] }]);
    expect(received.some((r) => r.url === "/hook")).toBe(true);
  });

  it("only fires rules of the context org", async () => {
    await addRule(
      "correios.delivered",
      [{ type: "webhook", url: `${serverUrl}/other` }],
      {},
      otherOrgId,
    );

    const results = await fireRulesForTrigger("correios.delivered", context, engine);

    expect(results).toEqual([]);
    expect(received).toEqual([]);
  });

  it("skips disabled rules", async () => {
    await addRule(
      "correios.delivered",
      [{ type: "webhook", url: `${serverUrl}/hook` }],
      {},
      defaultOrgId,
      false,
    );

    expect(await fireRulesForTrigger("correios.delivered", context, engine)).toEqual([]);
    expect(received).toEqual([]);
  });

  it("evaluates conditions — matches", async () => {
    const created = await addRule(
      "equipment.status_changed",
      [{ type: "webhook", url: `${serverUrl}/cond` }],
      { "equipment.status": "transit" },
    );

    const results = await fireRulesForTrigger("equipment.status_changed", context, engine);

    expect(results).toEqual([{ ruleId: created.id, matched: true, errors: [] }]);
    expect(received.some((r) => r.url === "/cond")).toBe(true);
  });

  it("evaluates conditions — rejects", async () => {
    const created = await addRule(
      "equipment.status_changed",
      [{ type: "webhook", url: `${serverUrl}/cond` }],
      { "equipment.status": "received" },
    );

    const results = await fireRulesForTrigger("equipment.status_changed", context, engine);

    expect(results).toEqual([{ ruleId: created.id, matched: false, errors: [] }]);
    expect(received).toEqual([]);
  });

  it("evaluates case.allEquipmentReceived against the case equipment", async () => {
    const conditions = { "case.allEquipmentReceived": "true" };

    expect(await matchesConditions(conditions, context, engine)).toBe(false);

    await db.update(equipment).set({ status: "received" }).where(eq(equipment.caseId, caseId));

    expect(await matchesConditions(conditions, context, engine)).toBe(true);
    expect(await matchesConditions(conditions, { orgId: defaultOrgId }, engine)).toBe(false);
  });

  it("reports a failure while evaluating conditions", async () => {
    const failing: EngineRepos = {
      ...engine,
      equipment: {
        ...engine.equipment,
        areAllCaseEquipmentReceived: async () => {
          throw new Error("db down");
        },
      },
    };

    const result = await executeRule(
      rule([{ type: "webhook", url: `${serverUrl}/x` }], { "case.allEquipmentReceived": "true" }),
      context,
      failing,
    );

    expect(result).toEqual({ ruleId: "rule-1", matched: false, errors: ["Error: db down"] });
  });

  it("renders templates with groups and aliases", () => {
    expect(
      renderTemplate(
        "{{task.title}}|{{ task }}|{{tag}}|{{item}}|{{status}}|{{case}}|{{case.name}}|{{equipment.tag}}|{{task.stepId}}|{{nope}}",
        context,
      ),
    ).toBe(
      "Bloquear acessos|Bloquear acessos|NB-1|Notebook|transit|Marina Lopes|Marina Lopes|NB-1|{{task.stepId}}|{{nope}}",
    );

    expect(renderTemplate("{{status}}", { orgId: defaultOrgId, task: context.task })).toBe("todo");
  });

  it("renders templates in Slack message", async () => {
    await addRule("task.status_changed", [
      {
        type: "slack",
        webhookUrl: `${serverUrl}/slack`,
        message: "{{task.title}} em {{task.phase}}",
      },
    ]);

    const results = await fireRulesForTrigger("task.status_changed", context, engine);

    expect(results[0].errors).toEqual([]);
    expect(JSON.parse(received.find((r) => r.url === "/slack")!.body)).toEqual({
      text: "Bloquear acessos em d0",
    });
  });

  it("chains update_task to task.status_changed rules", async () => {
    await addRule("correios.delivered", [{ type: "update_task", set: { status: "done" } }]);
    await addRule("task.status_changed", [{ type: "webhook", url: `${serverUrl}/chained` }], {
      "task.status": "done",
      "task.previousStatus": "todo",
    });

    const results = await fireRulesForTrigger("correios.delivered", context, engine);

    expect(results[0].errors).toEqual([]);
    expect(await taskStatus()).toBe("done");
    expect(received.some((r) => r.url === "/chained")).toBe(true);
  });

  it("chains update_equipment to equipment.status_changed rules", async () => {
    await addRule("correios.delivered", [
      { type: "update_equipment", set: { status: "received" } },
    ]);
    await addRule("equipment.status_changed", [{ type: "webhook", url: `${serverUrl}/eq` }], {
      "equipment.status": "received",
      "equipment.previousStatus": "transit",
    });

    await fireRulesForTrigger("correios.delivered", context, engine);

    expect(await equipmentStatus()).toBe("received");
    expect(received.some((r) => r.url === "/eq")).toBe(true);
  });

  it("stops chaining at MAX_CHAIN_DEPTH", async () => {
    expect(MAX_CHAIN_DEPTH).toBe(3);

    const hook = `${serverUrl}/depth`;

    await addRule(
      "task.status_changed",
      [
        { type: "webhook", url: hook },
        { type: "update_task", set: { status: "in_progress" } },
      ],
      { "task.status": "todo" },
    );
    await addRule(
      "task.status_changed",
      [
        { type: "webhook", url: hook },
        { type: "update_task", set: { status: "done" } },
      ],
      { "task.status": "in_progress" },
    );
    await addRule(
      "task.status_changed",
      [
        { type: "webhook", url: hook },
        { type: "update_task", set: { status: "todo" } },
      ],
      { "task.status": "done" },
    );

    const results = await fireRulesForTrigger("task.status_changed", context, engine);

    expect(received.filter((r) => r.url === "/depth")).toHaveLength(3);
    expect(results.filter((r) => r.matched)).toHaveLength(1);
    expect(await taskStatus()).toBe("todo");
    expect(await fireRulesForTrigger("task.status_changed", context, engine, 3)).toEqual([]);
  });

  async function addCronRule(cronSchedule: string | null, orgId = defaultOrgId, enabled = true) {
    const [row] = await db
      .insert(automationRules)
      .values({
        orgId,
        name: `cron ${cronSchedule}`,
        trigger: "schedule.cron",
        actions: [{ type: "correios_check" }],
        enabled,
        cronSchedule,
      })
      .returning();

    return row;
  }

  const runAt = (instant: string) => runScheduledRules(engine, new Date(instant));

  it("runs due scheduled rules across multiple orgs", async () => {
    await addCronRule("0 9 * * *");
    await addCronRule("0 9 * * *", otherOrgId);
    await addCronRule("0 9 * * *", otherOrgId, false);
    await addRule("correios.delivered", [{ type: "correios_check" }], {}, otherOrgId);

    const results = await runAt("2026-12-14T12:00:20.000Z");

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.matched && r.errors.length === 0)).toBe(true);
    expect(correiosChecks.sort()).toEqual([defaultOrgId, otherOrgId].sort());
  });

  it("runs a scheduled rule only in the five-minute slot that holds its minute", async () => {
    const onTheHour = await addCronRule("0 9 * * *");
    const offGrid = await addCronRule("3 9 * * 1-5");

    const due = async (instant: string) => (await runAt(instant)).map(({ ruleId }) => ruleId);

    expect(await due("2026-12-14T11:59:59.999Z")).toEqual([]);
    expect(await due("2026-12-14T12:00:00.000Z")).toEqual([onTheHour.id]);
    expect(await due("2026-12-14T12:04:59.999Z")).toEqual([onTheHour.id]);
    expect(await due("2026-12-14T12:05:00.000Z")).toEqual([offGrid.id]);
    expect(await due("2026-12-14T12:09:59.999Z")).toEqual([offGrid.id]);
    expect(await due("2026-12-14T12:10:00.000Z")).toEqual([]);
    expect(await due("2026-12-13T12:05:00.000Z")).toEqual([]);
  });

  it("caps how many scheduled rules one org runs per slot so others still run", async () => {
    for (let index = 0; index <= MAX_SCHEDULED_RULES_PER_ORG_RUN; index++) {
      await addCronRule("0 9 * * *");
    }

    await addCronRule("0 9 * * *", otherOrgId);

    const results = await runAt("2026-12-14T12:00:00.000Z");

    expect(results).toHaveLength(MAX_SCHEDULED_RULES_PER_ORG_RUN + 1);
    expect(correiosChecks.filter((orgId) => orgId === defaultOrgId)).toHaveLength(
      MAX_SCHEDULED_RULES_PER_ORG_RUN,
    );
    expect(correiosChecks).toContain(otherOrgId);
  });

  it("reads schedules in São Paulo time", async () => {
    const rule = await addCronRule("0 9 * * *");

    expect(await runAt("2026-12-14T09:00:00.000Z")).toEqual([]);
    expect(await runAt("2026-12-14T12:00:00.000Z")).toEqual([
      { ruleId: rule.id, matched: true, errors: [] },
    ]);
  });

  it("runs a rule once per run even when several minutes of the slot match", async () => {
    const rule = await addCronRule("* * * * *");

    expect(await runAt("2026-12-14T12:07:00.000Z")).toEqual([
      { ruleId: rule.id, matched: true, errors: [] },
    ]);
    expect(correiosChecks).toEqual([defaultOrgId]);
  });

  it("never runs a scheduled rule with a missing or unparseable schedule", async () => {
    await addCronRule(null);
    await addCronRule("");
    await addCronRule("todo dia às 9h");
    await addCronRule("0 9 * *");
    await addCronRule("0 25 * * *");

    expect(await runAt("2026-12-14T12:00:00.000Z")).toEqual([]);
    expect(correiosChecks).toEqual([]);
  });

  it("succeeds without calling out for slack, e-mail and webhook actions in the demo organization", async () => {
    const before = received.length;

    const result = await executeRule(
      rule([
        { type: "slack", webhookUrl: `${serverUrl}/slack`, message: "oi" },
        { type: "email", to: "someone@example.com", subject: "s", body: "b" },
        { type: "webhook", url: `${serverUrl}/hook` },
      ]),
      { ...context, orgId: demoOrgId },
      engine,
    );

    expect(result.errors).toEqual([]);
    expect(received.length).toBe(before);
    expect(emails).toEqual([]);
  });

  it("handles Slack webhook action", async () => {
    const results = await executeRule(
      rule([{ type: "slack", webhookUrl: `${serverUrl}/slack`, message: "oi" }]),
      context,
      engine,
    );

    expect(results.errors).toEqual([]);
    expect(JSON.parse(received.find((r) => r.url === "/slack")!.body)).toEqual({ text: "oi" });
  });

  it("reports Slack webhook HTTP failure", async () => {
    const result = await executeRule(
      rule([{ type: "slack", webhookUrl: `${serverUrl}/fail`, message: "oi" }]),
      context,
      engine,
    );

    expect(result.errors).toEqual(["slack: HTTP 500"]);
  });

  it("refuses Slack webhooks and webhooks that do not point to a public https address", async () => {
    const publicOnly: EngineRepos = { ...engine, parseOutboundUrl: parsePublicUrl };
    const before = received.length;

    const result = await executeRule(
      rule([
        { type: "slack", webhookUrl: `${serverUrl}/slack`, message: "oi" },
        { type: "webhook", url: `${serverUrl}/hook` },
        { type: "webhook", url: "https://169.254.169.254/latest/meta-data" },
      ]),
      context,
      publicOnly,
    );

    expect(result.errors).toEqual([
      "slack: webhookUrl must be a public https address",
      "webhook: url must be a public https address",
      "webhook: url must be a public https address",
    ]);
    expect(received.length).toBe(before);
  });

  it("posts to Slack with the organization's token", async () => {
    const result = await executeRule(
      rule([{ type: "slack", channel: "#rh", message: "{{task.title}}" }]),
      context,
      withSlackToken(),
    );

    expect(result.errors).toEqual([]);

    const post = received.find((r) => r.url === "/chat.postMessage")!;
    const params = new URLSearchParams(post.body);

    expect(params.get("channel")).toBe("#rh");
    expect(params.get("text")).toBe("Bloquear acessos");
    expect(post.authorization).toBe("Bearer xoxb-org");
    expect(tokenOrgs).toEqual([defaultOrgId]);
  });

  it("ignores a bot token left inline in a stored rule", async () => {
    const stored = rule([
      { type: "slack", botToken: "xoxb-inline", channel: "#rh", message: "oi" },
    ]);

    expect((await executeRule(stored, context, withSlackToken())).errors).toEqual([]);
    expect(received.find((r) => r.url === "/chat.postMessage")?.authorization).toBe(
      "Bearer xoxb-org",
    );

    received.length = 0;

    expect((await executeRule(stored, context, engine)).errors).toEqual([
      "slack: Slack is not connected",
    ]);
    expect(received).toEqual([]);
  });

  it("reports Slack bot API errors", async () => {
    const result = await executeRule(
      rule([{ type: "slack", channel: "#x", message: "oi" }]),
      context,
      withSlackToken("/slack-error/"),
    );

    expect(result.errors).toEqual(["slack: channel_not_found"]);
  });

  it("reports Slack misconfiguration", async () => {
    expect((await executeRule(rule([{ type: "slack" }]), context, engine)).errors).toEqual([
      "slack: slack requires message",
    ]);

    expect(
      (await executeRule(rule([{ type: "slack", message: "oi" }]), context, withSlackToken()))
        .errors,
    ).toEqual(["slack: slack requires webhookUrl or channel"]);
    expect(tokenOrgs).toEqual([]);

    expect(
      (await executeRule(rule([{ type: "slack", channel: "#rh", message: "oi" }]), context, engine))
        .errors,
    ).toEqual(["slack: Slack is not connected"]);
  });

  it("sends e-mail through the injected sender", async () => {
    const result = await executeRule(
      rule([
        {
          type: "email",
          to: "dev@example.com",
          subject: "{{tag}} devolvido",
          body: "<p>{{case.name}}</p>",
        },
      ]),
      context,
      engine,
    );

    expect(result.errors).toEqual([]);
    expect(emails).toEqual([
      {
        to: "dev@example.com",
        subject: "NB-1 devolvido",
        text: "Marina Lopes",
        html: "Marina Lopes",
      },
    ]);
  });

  it("escapes context values in the e-mail body and keeps the subject as plain text", async () => {
    const name = `Ana <script>alert("x")</script> & Cia`;

    const result = await executeRule(
      rule([
        {
          type: "email",
          to: "dev@example.com",
          subject: "Caso {{case}}",
          body: "<p>{{case}}</p><p>{{nope}}</p>",
        },
      ]),
      { ...context, case: { id: caseId, name } },
      engine,
    );

    expect(result.errors).toEqual([]);
    expect(emails).toEqual([
      {
        to: "dev@example.com",
        subject: `Caso ${name}`,
        text: `${name}\n{{nope}}`,
        html: "Ana &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Cia<br>{{nope}}",
      },
    ]);
  });

  it("sends rule e-mail as plain text without the author's markup", async () => {
    const result = await executeRule(
      rule([
        {
          type: "email",
          to: "dev@example.com",
          subject: "Aviso\r\nBcc: x@example.com",
          body: '<p>Clique <a href="https://phish.example">aqui</a></p><script>x()</script>Linha 2',
        },
      ]),
      context,
      engine,
    );

    expect(result.errors).toEqual([]);
    expect(emails).toEqual([
      {
        to: "dev@example.com",
        subject: "Aviso Bcc: x@example.com",
        text: "Clique aqui\nLinha 2",
        html: "Clique aqui<br>Linha 2",
      },
    ]);
  });

  it("only e-mails members of the organization", async () => {
    expect(
      (await executeRule(rule([{ type: "email", to: "stranger@example.com" }]), context, engine))
        .errors,
    ).toEqual(["email: email recipient must be a member of the organization"]);
    expect(
      (await executeRule(rule([{ type: "email", to: "not-an-address" }]), context, engine)).errors,
    ).toEqual(["email: email requires to"]);
    expect(emails).toEqual([]);
  });

  it("stops rule e-mail once the organization's daily limit is spent", async () => {
    emailQuotaLeft = 1;

    const result = await executeRule(
      rule([
        { type: "email", to: "dev@example.com" },
        { type: "email", to: "dev@example.com" },
      ]),
      context,
      engine,
    );

    expect(result.errors).toEqual(["email: daily e-mail limit reached"]);
    expect(emails).toHaveLength(1);
  });

  it("uses default email subject and body", async () => {
    await executeRule(rule([{ type: "email", to: "dev@example.com" }]), context, engine);

    expect(emails).toEqual([{ to: "dev@example.com", subject: "Offboard", text: "", html: "" }]);
  });

  it("reports email failures", async () => {
    expect(
      (await executeRule(rule([{ type: "email", to: "fail@example.com" }]), context, engine))
        .errors,
    ).toEqual(["email: Error: Invalid recipient"]);

    expect((await executeRule(rule([{ type: "email" }]), context, engine)).errors).toEqual([
      "email: email requires to",
    ]);

    emailOn = false;

    expect(
      (await executeRule(rule([{ type: "email", to: "a@example.com" }]), context, engine)).errors,
    ).toEqual(["email: E-mail disabled"]);
    expect(emails).toEqual([]);
  });

  it("handles webhook action", async () => {
    const result = await executeRule(
      rule([{ type: "webhook", url: `${serverUrl}/hook`, method: "PUT" }]),
      context,
      engine,
    );

    const req = received.find((r) => r.url === "/hook")!;

    expect(result.errors).toEqual([]);
    expect(req.method).toBe("PUT");
    expect(JSON.parse(req.body).task.title).toBe("Bloquear acessos");
    expect(JSON.parse(req.body).orgId).toBeUndefined();
  });

  it("defaults the webhook method and reports failures", async () => {
    await executeRule(rule([{ type: "webhook", url: `${serverUrl}/default` }]), context, engine);

    expect(received.find((r) => r.url === "/default")?.method).toBe("POST");

    expect(
      (await executeRule(rule([{ type: "webhook", url: `${serverUrl}/fail` }]), context, engine))
        .errors,
    ).toEqual(["webhook: HTTP 500"]);

    expect((await executeRule(rule([{ type: "webhook" }]), context, engine)).errors).toEqual([
      "webhook: webhook requires url",
    ]);
  });

  it("catches thrown errors from unreachable hosts", async () => {
    const result = await executeRule(
      rule([{ type: "webhook", url: "http://127.0.0.1:1/unreachable" }]),
      context,
      engine,
    );

    expect(result.matched).toBe(true);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/^webhook: /);
  });

  it("handles correios_check action", async () => {
    const result = await executeRule(rule([{ type: "correios_check" }]), context, engine);

    expect(result.errors).toEqual([]);
    expect(correiosChecks).toEqual([defaultOrgId]);

    expect((await executeRule(rule([{ type: "correios_check" }]), context, bare)).errors).toEqual([
      "correios_check: correios_check is not available",
    ]);
  });

  it("reports a correios_check for an organization with Correios switched off", async () => {
    const off: EngineRepos = { ...engine, runCorreiosCheck: async () => "disabled" };

    expect((await executeRule(rule([{ type: "correios_check" }]), context, off)).errors).toEqual([
      "correios_check: Correios disabled",
    ]);
  });

  it("validates update_task and update_equipment actions", async () => {
    const noTask = { orgId: defaultOrgId };

    const run = async (actions: RuleAction[], ctx: RuleContext) =>
      (await executeRule(rule(actions), ctx, engine)).errors;

    expect(await run([{ type: "update_task" }], context)).toEqual([
      "update_task: update_task requires set.status",
    ]);
    expect(await run([{ type: "update_task", set: { status: "done" } }], noTask)).toEqual([
      "update_task: update_task requires a task in context",
    ]);
    expect(await run([{ type: "update_task", set: { status: "todo" } }], context)).toEqual([]);
    expect(
      await run([{ type: "update_task", set: { status: "done" } }], {
        ...context,
        task: { ...context.task!, id: missingId },
      }),
    ).toEqual(["update_task: task not found"]);

    expect(await run([{ type: "update_equipment" }], context)).toEqual([
      "update_equipment: update_equipment requires set.status",
    ]);
    expect(await run([{ type: "update_equipment", set: { status: "received" } }], noTask)).toEqual([
      "update_equipment: update_equipment requires equipment in context",
    ]);
    expect(await run([{ type: "update_equipment", set: { status: "transit" } }], context)).toEqual(
      [],
    );
    expect(
      await run([{ type: "update_equipment", set: { status: "received" } }], {
        ...context,
        equipment: { ...context.equipment!, id: missingId },
      }),
    ).toEqual(["update_equipment: equipment not found"]);

    expect(await taskStatus()).toBe("todo");
    expect(await equipmentStatus()).toBe("transit");
  });

  it("does not update rows of another org", async () => {
    const result = await executeRule(
      rule([{ type: "update_task", set: { status: "done" } }]),
      { ...context, orgId: otherOrgId },
      engine,
    );

    expect(result.errors).toEqual(["update_task: task not found"]);
    expect(await taskStatus()).toBe("todo");
  });

  it("returns error for unknown action type", async () => {
    const result = await executeRule(
      { ...rule([]), actions: JSON.parse('[{"type":"explode"}]') },
      context,
      engine,
    );

    expect(result).toEqual({
      ruleId: "rule-1",
      matched: true,
      errors: ["explode: unknown action type explode"],
    });
  });

  it("survives a broken DB on fireRulesForTrigger", async () => {
    const brokenDb = createClient("postgres://offboard@127.0.0.1:1/none");

    try {
      const broken: EngineRepos = {
        ...engine,
        automationRules: {
          ...engine.automationRules,
          getEnabledRulesByTrigger: () => brokenDb.select().from(automationRules),
        },
      };

      expect(await fireRulesForTrigger("task.status_changed", context, broken)).toEqual([]);
    } finally {
      await brokenDb.$client.end().catch(() => undefined);
    }
  });
});
