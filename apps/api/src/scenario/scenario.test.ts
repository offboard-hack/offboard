import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@offboard/db/client";
import {
  authRateLimit,
  authUser,
  benefitAssignments,
  copayProducts,
  demoSearchUsage,
  integrations,
  jobs,
  offboardingCases,
  organizations,
  plans,
  subscriptions,
  talentProfiles,
  teamMembers,
} from "@offboard/db/schema";
import { seedCatalog } from "@offboard/db/seed-database";
import { inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createRuntimeAuth } from "../features/auth/auth.js";
import { latestCode, readOutbox } from "../shared/dev-outbox.js";
import { parseAnyUrl } from "../shared/public-url.js";
import { createRepositories } from "../repositories.js";
import type { Context } from "./context.js";
import { createHttp } from "./http.js";
import { startReceiver } from "./receiver.js";
import { runScenario } from "./run.js";
import { orgs, people } from "./scenarios.js";
import { findCandidates } from "./steps-rehearsal.js";
import { ensureOrg, signIn } from "./steps.js";

const url = process.env.TEST_DATABASE_URL;
const webOrigin = "http://localhost:5173";
const webhookSecret = "scenario-test-webhook-secret-0001";

describe.skipIf(!url)("scenario runner against the in-process API", () => {
  const db = createClient(url ?? "");
  const repos = createRepositories(db);
  const outbox = join(mkdtempSync(join(tmpdir(), "offboard-scenario-")), "mail.jsonl");

  const { auth, sender } = createRuntimeAuth(db, repos.talent, undefined, {
    env: {
      BETTER_AUTH_URL: webOrigin,
      BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
      EMAIL_PROVIDER: "console",
      NODE_ENV: "test",
      DEV_EMAIL_OUTBOX: outbox,
    },
  });

  const issued: string[] = [];

  const app = createApp(webOrigin, repos, {
    auth,
    sendEmail: (message) => sender.send(message),
    secretKey: "scenario-secret-key-for-tests-0001",
    parseOutboundUrl: parseAnyUrl,
    abacatepayWebhookSecret: webhookSecret,
    abacatepay: {
      configured: true,
      createSubscriptionCheckout: async () => {
        const id = `bill_${issued.length + 1}`;
        issued.push(id);

        return { id, url: `https://checkout.example.com/pay/${id}` };
      },
      refundCheckout: () => Promise.resolve(),
      cancelSubscription: async () => undefined,
    },
    catalog: [],
    runInBackground: () => undefined,
  });

  function context(env: Record<string, string | undefined> = {}) {
    const lines: string[] = [];

    const ctx = {
      http: createHttp((request) => app.handle(request), webOrigin, webOrigin),
      env,
      webOrigin,
      async readCode(email) {
        const code = latestCode(readOutbox(outbox), email);

        if (!code) throw new Error("No code delivered");

        return code;
      },
      seedCatalog: () => seedCatalog(db),
      startReceiver,
      newId: randomUUID,
      today: () => new Date().toISOString().slice(0, 10),
      log: (line) => lines.push(line),
      sessions: new Map(),
      logins: [],
    } satisfies Context;

    return { ctx, lines };
  }

  beforeAll(() =>
    migrate(db, {
      migrationsFolder: fileURLToPath(new URL("../../../../packages/db/drizzle", import.meta.url)),
    }),
  );

  beforeEach(async () => {
    await db.delete(authRateLimit);
    await db.delete(demoSearchUsage);
  });

  afterAll(async () => {
    const found = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        inArray(
          organizations.slug,
          orgs.map((entry) => entry.org.slug),
        ),
      );

    const ids = found.map((row) => row.id);

    await db.delete(authUser).where(
      inArray(
        authUser.email,
        Object.values(people).map((person) => person.email),
      ),
    );

    await db.delete(copayProducts);
    await db.delete(jobs).where(inArray(jobs.sourceKey, ["scenario-co:1001", "scenario-co:1002"]));

    if (ids.length > 0) {
      await db.delete(integrations).where(inArray(integrations.orgId, ids));
      await db.delete(subscriptions).where(inArray(subscriptions.orgId, ids));
      await db.delete(talentProfiles).where(inArray(talentProfiles.orgId, ids));
      await db.delete(offboardingCases).where(inArray(offboardingCases.orgId, ids));
      await db.delete(teamMembers).where(inArray(teamMembers.orgId, ids));
      await db.delete(organizations).where(inArray(organizations.id, ids));
    }

    await db.$client.end();
  });

  it("adds people twice through the API, signing in with console codes and applying the policy", async () => {
    const first = context();
    await runScenario("add-person", first.ctx);

    expect(first.lines).toContain("created org Aurora Cosméticos");
    expect(first.lines).toContain("Marina Lopes got benefit Silver (source default)");
    expect(first.lines).toContain("Rafael Mendes got benefit Gold (source rule)");

    const second = context();
    await runScenario("add-person", second.ctx);

    expect(second.lines).toContain("org Aurora Cosméticos already exists");
    expect(second.lines).toContain(
      "found Marina Lopes (Marketing), access for marina.colaboradora@aurora.example.com",
    );

    const scenarioOrgs = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(
        inArray(
          organizations.slug,
          orgs.map((entry) => entry.org.slug),
        ),
      );

    expect(
      await db
        .select()
        .from(benefitAssignments)
        .where(
          inArray(
            benefitAssignments.orgId,
            scenarioOrgs.map((row) => row.id),
          ),
        ),
    ).toHaveLength(2);
    expect(second.lines).toContain("log in to see the result:");
  });

  it("runs every scenario twice and leaves the same state", async () => {
    const first = context();

    await runScenario("all", first.ctx);

    const { lines } = first;

    expect(lines).toContain("created org Horizonte Logística");
    expect(lines).toContain("created org Vale Verde Agro");
    expect(lines).toContain("company plan silver skipped: ABACATEPAY_API_KEY not set");
    expect(lines).toContain("Carreira Pro skipped: ABACATEPAY_API_KEY not set");
    expect(lines).toContain("skipped: AI not configured");
    expect(lines).toContain("Marina Lopes benefit overridden manually to platinum");
    expect(lines).toContain(
      "Marina Lopes still has the manual Platinum benefit after the policy ran again",
    );
    expect(lines).toContain("Helena Pires applied to Analista de Marketing Pleno");
    expect(lines).toContain("Analista de Growth moved to offer");
    expect(lines).toContain("Analista de Marketing Digital closed as rejected");
    expect(lines).toContain("Helena Pires scheduled an interview with RH da Mercado Fino");
    expect(lines).toContain(
      "Helena Pires saved 6 answers (1 sensitive) and profile fields: gender shared, disability private",
    );
    expect(lines).toContain(
      "Helena Pires rejected Analista de CRM for location, undid it, then rejected it for salary",
    );
    expect(lines).toContain(
      "Nina Castro: SCN-1001 marked returned, SCN-1002 in transit, SCN-1003 back in inventory",
    );
    expect(lines).toContain("8 integrations configured, 6 connected");
    expect(
      lines.some((line) =>
        line.startsWith('completing "Fechar ponto e banco de horas" fired the webhook'),
      ),
    ).toBe(true);

    const second = context();

    await runScenario("all", second.ctx);

    expect(second.lines).toContain("org Aurora Cosméticos already exists");
    expect(second.lines.some((line) => line.startsWith("Helena Pires applied to"))).toBe(false);
    expect(second.lines).toContain("kept Notebook Dell Latitude 5440 (SCN-1001) for Nina Castro");
    expect(second.lines).toContain("Marina Lopes benefit overridden manually to platinum");

    const reply = await second.ctx.http("GET", "/me/applications", {
      cookie: (await signIn(second.ctx, "employee", people.helena.email)).cookie,
    });

    expect(
      z
        .array(z.object({ status: z.string() }))
        .parse(reply.body)
        .map((item) => item.status)
        .sort(),
    ).toEqual(["closed", "interview", "offer", "sent"]);
  });

  it("completes the offboarding checklist and the exit survey", async () => {
    const { ctx, lines } = context();
    await runScenario("offboarding", ctx);

    expect(lines.some((line) => /Gustavo Ribeiro: \d+ of \d+ tasks moved to done/.test(line))).toBe(
      true,
    );
    expect(lines).toContain("Gustavo Ribeiro exit survey submitted (NPS 9)");
  });

  it("runs the career flow and upgrades to Carreira Pro through a signed webhook", async () => {
    const { ctx, lines } = context({
      ABACATEPAY_API_KEY: "sandbox-key",
      ABACATEPAY_WEBHOOK_SECRET: webhookSecret,
    });

    await runScenario("career", ctx);

    expect(lines).toContain("Helena Pires saved a base résumé");
    expect(lines.some((line) => line.startsWith("Helena Pires sees"))).toBe(true);
    expect(lines).toContain("Helena Pires Carreira Pro is active");

    const again = context({
      ABACATEPAY_API_KEY: "sandbox-key",
      ABACATEPAY_WEBHOOK_SECRET: webhookSecret,
    });

    await runScenario("career", again.ctx);

    expect(again.lines).toContain("Helena Pires Carreira Pro already active");
  });

  it("subscribes a company through the checkout route and activates it from a signed webhook", async () => {
    const { ctx, lines } = context({
      ABACATEPAY_API_KEY: "sandbox-key",
      ABACATEPAY_WEBHOOK_SECRET: webhookSecret,
    });

    await runScenario("company-payment", ctx);

    expect(lines).toContain("company subscription is active on silver");

    const admin = await ensureOrg(ctx, orgs[1].org);
    const reply = await ctx.http("GET", "/billing/subscription", { cookie: admin.session.cookie });

    expect(reply.body).toMatchObject({ status: "active", plan: { slug: "silver" } });

    const again = context({
      ABACATEPAY_API_KEY: "sandbox-key",
      ABACATEPAY_WEBHOOK_SECRET: webhookSecret,
    });

    await runScenario("company-payment", again.ctx);

    expect(again.lines).toContain("company subscription already active on silver");
  });
  it("pays, repeats and cancels the benefit co-pay through a signed webhook with the issued bill id", async () => {
    const env = {
      ABACATEPAY_API_KEY: "sandbox-key",
      ABACATEPAY_WEBHOOK_SECRET: webhookSecret,
    };

    await db.delete(benefitAssignments);

    const none = context(env);

    await runScenario("benefit-copay", none.ctx);

    expect(none.lines.some((line) => line.includes("has no co-pay on offer"))).toBe(true);

    const planRows = await db.select({ id: plans.id, slug: plans.slug }).from(plans);
    const idOf = (slug: string) => planRows.find((row) => row.slug === slug)!.id;

    await db.insert(copayProducts).values({
      fromPlanId: idOf("silver"),
      toPlanId: idOf("gold"),
      abacatePayProductId: "prod_x",
    });

    const first = context(env);
    const before = issued.length;

    await runScenario("benefit-copay", first.ctx);

    expect(issued.slice(before)).toHaveLength(1);
    expect(first.lines).toContain("Marina Lopes co-pay is active and the benefit is now Gold");
    expect(
      first.lines.some((line) => /canceled the co-pay; Gold stays until \d{4}-/.test(line)),
    ).toBe(true);
    expect(first.lines).toContain(
      `AbacatePay sandbox checkout: https://checkout.example.com/pay/${issued.at(-1)}`,
    );

    const second = context(env);

    await runScenario("benefit-copay", second.ctx);

    expect(
      second.lines.some((line) => line.startsWith("Marina Lopes co-pay already canceled until")),
    ).toBe(true);
    expect(issued.slice(before)).toHaveLength(1);
  });

  it("skips the AI Apply rehearsal without keys and picks only open Greenhouse jobs", async () => {
    const { ctx, lines } = context();

    await runScenario("ai-apply-rehearsal", ctx);

    expect(lines).toContain("skipped: AI not configured");

    await db.insert(jobs).values([
      {
        origin: "external",
        source: "greenhouse",
        sourceKey: "scenario-co:1001",
        title: "Engenheira de plataforma",
        company: "Acme",
        url: "https://boards.greenhouse.io/acme/jobs/1001",
      },
      {
        origin: "external",
        source: "greenhouse",
        sourceKey: "scenario-co:1002",
        title: "Vaga encerrada",
        company: "Acme",
        url: "https://boards.greenhouse.io/acme/jobs/1002",
        closedAt: new Date(),
      },
    ]);

    const cookie = (await signIn(ctx, "employee", people.helena.email)).cookie;
    const found = await findCandidates(ctx, cookie);

    const titles = found.map((job) => job.title);

    expect(titles).toContain("Engenheira de plataforma");
    expect(titles).not.toContain("Vaga encerrada");
  });
});
