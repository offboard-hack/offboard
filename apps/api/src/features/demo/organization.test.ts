import { fileURLToPath } from "node:url";
import { createClient } from "@offboard/db/client";
import {
  demoCases,
  demoEmployeeEmail,
  demoMemberEmail,
  demoOrgId,
  demoProfileCase,
  demoResume,
  seedPlans,
  shiftDate,
} from "@offboard/db/demo-fixture";
import {
  applications,
  authSession,
  authUser,
  employeeAccess,
  equipment,
  integrations,
  jobs,
  offboardingCases,
  organizations,
  plans,
  publicPages,
  resumes,
  subscriptions,
  talentPreferences,
  talentProfiles,
  tasks,
  teamMembers,
} from "@offboard/db/schema";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emptyEmployeePlan } from "@offboard/employee";
import { saoPauloDate } from "../../shared/sao-paulo-date.js";
import { createDemoOrganizationRepository, demoPublicSlug } from "./organization.js";

const url = process.env.TEST_DATABASE_URL;

const otherOrgId = "00000000-0000-4000-8000-0000000000aa";

describe.skipIf(!url)("demo organization", () => {
  const db = createClient(url ?? "");
  const repo = createDemoOrganizationRepository(db);

  const demoCase = () =>
    db
      .select()
      .from(offboardingCases)
      .where(and(eq(offboardingCases.orgId, demoOrgId), eq(offboardingCases.name, demoProfileCase)))
      .then(([row]) => row);

  const demoProfile = () =>
    db
      .select()
      .from(talentProfiles)
      .where(eq(talentProfiles.orgId, demoOrgId))
      .then(([row]) => row);

  async function addJob(title: string, postedDaysAgo: number, closed = false) {
    const [job] = await db
      .insert(jobs)
      .values({
        origin: "external",
        source: "greenhouse",
        sourceKey: title,
        title,
        company: "Acme",
        url: `https://example.com/${title}`,
        postedAt: new Date(Date.now() - postedDaysAgo * 86_400_000),
        closedAt: closed ? new Date() : null,
      })
      .returning({ id: jobs.id });

    return job.id;
  }

  beforeAll(async () => {
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../../packages/db/drizzle", import.meta.url),
      ),
    });
    await db.insert(plans).values(seedPlans).onConflictDoNothing({ target: plans.slug });
  });

  beforeEach(async () => {
    await repo.clear();
    await db.delete(applications);
    await db.delete(resumes).where(isNotNull(resumes.jobId));
    await db.delete(resumes).where(eq(resumes.kind, "tailored"));
    await db.delete(jobs);
    await db.delete(equipment).where(eq(equipment.orgId, otherOrgId));
    await db.delete(offboardingCases).where(eq(offboardingCases.orgId, otherOrgId));
    await db.delete(talentProfiles).where(eq(talentProfiles.orgId, otherOrgId));
    await db.delete(teamMembers).where(eq(teamMembers.orgId, otherOrgId));
    await db.delete(organizations).where(eq(organizations.id, otherOrgId));
    await db.delete(organizations).where(eq(organizations.id, demoOrgId));
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it("reports no reset day before the organization exists", async () => {
    expect(await repo.lastResetDay()).toBeNull();
  });

  it("creates the demo organization with today's dates", async () => {
    await repo.reset("2026-12-01");

    expect(await repo.lastResetDay()).toBe(saoPauloDate(new Date()));

    const [member] = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.email, demoMemberEmail));

    expect(member).toMatchObject({ orgId: demoOrgId, role: "admin" });

    const fixture = demoCases.find((item) => item.name === demoProfileCase);
    const created = await demoCase();
    expect(created.deadline).toBe(shiftDate(fixture?.deadline ?? "", 18));

    const [access] = await db
      .select()
      .from(employeeAccess)
      .where(eq(employeeAccess.caseId, created.id));

    expect(access).toMatchObject({ email: demoEmployeeEmail, orgId: demoOrgId });

    const profile = await demoProfile();
    expect(profile.caseId).toBe(created.id);
    expect(profile.personalEmail.endsWith("@demo.off-board.xyz")).toBe(true);

    const own = await db.select().from(resumes).where(eq(resumes.profileId, profile.id));
    expect(own.map((item) => item.kind)).toEqual(["base"]);

    const preferences = await db
      .select()
      .from(talentPreferences)
      .where(eq(talentPreferences.profileId, profile.id));

    expect(preferences).toHaveLength(1);

    const demoTasks = await db.select().from(tasks).where(eq(tasks.orgId, demoOrgId));
    expect(demoTasks.length).toBe(demoCases.reduce((sum, item) => sum + item.tasks.length, 0));
  });

  it("takes the demo collaborator address back from another organization", async () => {
    await db.insert(organizations).values({ id: otherOrgId, name: "Outra", slug: "outra" });

    const [squatted] = await db
      .insert(offboardingCases)
      .values({
        orgId: otherOrgId,
        name: "Squat",
        role: "x",
        department: "y",
        deadline: "2026-12-10",
      })
      .returning({ id: offboardingCases.id });

    await db.insert(employeeAccess).values({
      caseId: squatted.id,
      orgId: otherOrgId,
      email: demoEmployeeEmail.toUpperCase(),
      plan: emptyEmployeePlan,
    });

    await repo.reset("2026-12-01");

    const [other] = await db
      .select({ email: employeeAccess.email })
      .from(employeeAccess)
      .where(eq(employeeAccess.caseId, squatted.id));

    expect(other.email).toBeNull();
  });

  it("keeps the paid Correios lookup off in the demo organization", async () => {
    await repo.reset("2026-12-01");

    const rows = await db
      .select({ name: integrations.name, status: integrations.status })
      .from(integrations)
      .where(eq(integrations.orgId, demoOrgId));

    expect(rows).toContainEqual({ name: "Transportadora::Correios", status: "disconnected" });
    expect(rows).toContainEqual({ name: "E-mail", status: "connected" });
  });

  it("puts edits back and leaves other organizations alone", async () => {
    await repo.reset("2026-12-01");

    await db.insert(organizations).values({ id: otherOrgId, name: "Outra", slug: "outra" });

    const [otherCase] = await db
      .insert(offboardingCases)
      .values({
        orgId: otherOrgId,
        name: "Real",
        role: "Dev",
        department: "TI",
        deadline: "2026-12-10",
      })
      .returning();

    await db
      .insert(teamMembers)
      .values({ orgId: otherOrgId, name: "Real RH", email: "rh@outra.example", role: "admin" });
    await db.insert(equipment).values({
      orgId: otherOrgId,
      caseId: otherCase.id,
      item: "Notebook",
      tag: "OUT-1",
      returnMethod: "pickup",
      status: "with_person",
    });

    await db.insert(offboardingCases).values({
      orgId: demoOrgId,
      name: "Extra",
      role: "x",
      department: "y",
      deadline: "2026-12-01",
    });
    const [first] = await db.select().from(tasks).where(eq(tasks.orgId, demoOrgId)).limit(1);
    await db.delete(tasks).where(eq(tasks.id, first.id));
    const profile = await demoProfile();
    await db
      .update(resumes)
      .set({ content: { ...demoResume.content, headline: { id: "h", text: "Editado" } } })
      .where(eq(resumes.profileId, profile.id));

    await repo.reset("2026-12-02");

    const cases = await db
      .select()
      .from(offboardingCases)
      .where(eq(offboardingCases.orgId, demoOrgId));

    expect(cases.map((item) => item.name).sort()).toEqual(
      demoCases.map((item) => item.name).sort(),
    );

    const demoTasks = await db.select().from(tasks).where(eq(tasks.orgId, demoOrgId));
    expect(demoTasks.some((item) => item.title === first.title)).toBe(true);

    const [resume] = await db
      .select()
      .from(resumes)
      .where(eq(resumes.profileId, (await demoProfile()).id));

    expect(resume.content).toEqual(demoResume.content);

    expect(
      await db.select().from(offboardingCases).where(eq(offboardingCases.id, otherCase.id)),
    ).toHaveLength(1);
    expect(
      await db.select().from(teamMembers).where(eq(teamMembers.orgId, otherOrgId)),
    ).toHaveLength(1);
    expect(await db.select().from(equipment).where(eq(equipment.orgId, otherOrgId))).toHaveLength(
      1,
    );
  });

  it("subscribes to the demo plan and never adds plans to the catalog", async () => {
    await repo.reset("2026-12-01");

    const [subscription] = await db
      .select({ slug: plans.slug })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .where(eq(subscriptions.orgId, demoOrgId));

    expect(subscription).toEqual({ slug: "platinum-premium" });

    await db
      .update(plans)
      .set({ slug: "platinum-premium-renamed" })
      .where(eq(plans.slug, "platinum-premium"));

    try {
      await repo.reset("2026-12-02");

      expect(await db.select().from(plans).where(eq(plans.slug, "platinum-premium"))).toEqual([]);
      expect(
        await db.select().from(subscriptions).where(eq(subscriptions.orgId, demoOrgId)),
      ).toEqual([]);
    } finally {
      await repo.clear();
      await db
        .update(plans)
        .set({ slug: "platinum-premium" })
        .where(eq(plans.slug, "platinum-premium-renamed"));
    }
  });

  it("creates no applications when the catalog has no open jobs", async () => {
    await addJob("closed", 1, true);

    await repo.reset("2026-12-01");

    expect(await db.select().from(applications)).toHaveLength(0);
    expect(await demoProfile()).toBeDefined();
  });

  it("applies to the newest open catalog jobs", async () => {
    const oldest = await addJob("oldest", 9);
    const newer = [await addJob("a", 3), await addJob("b", 2), await addJob("c", 1)];
    const closed = await addJob("closed", 0, true);

    await repo.reset("2026-12-01");

    const applied = await db.select().from(applications);
    expect(applied.map((item) => item.jobId).sort()).toEqual([...newer].sort());
    expect(applied.some((item) => item.jobId === oldest || item.jobId === closed)).toBe(false);
    expect(applied.map((item) => item.status).sort()).toEqual(["in_review", "interview", "sent"]);
  });

  it("keeps a résumé version for each of the next open jobs", async () => {
    const applied = [await addJob("a", 3), await addJob("b", 2), await addJob("c", 1)];
    const next = [await addJob("d", 4), await addJob("e", 5)];
    await addJob("f", 6);

    await repo.reset("2026-12-01");

    const versions = await db
      .select()
      .from(resumes)
      .where(and(eq(resumes.profileId, (await demoProfile()).id), eq(resumes.kind, "tailored")))
      .orderBy(desc(resumes.updatedAt));

    expect(versions.map((item) => item.jobId)).toEqual(next);
    expect(versions.map((item) => item.status)).toEqual(["ready", "draft"]);
    expect(versions.map((item) => item.matchScore)).toEqual([92, 85]);
    expect(versions.some((item) => applied.includes(item.jobId ?? ""))).toBe(false);

    const used = await db.select({ resumeId: applications.resumeId }).from(applications);
    expect(used.some((item) => versions.some((version) => version.id === item.resumeId))).toBe(
      false,
    );
  });

  it("keeps one version when a single open job is left after the applications", async () => {
    await addJob("a", 3);
    await addJob("b", 2);
    await addJob("c", 1);
    const next = await addJob("d", 4);

    await repo.reset("2026-12-01");

    const versions = await db
      .select()
      .from(resumes)
      .where(and(eq(resumes.profileId, (await demoProfile()).id), eq(resumes.kind, "tailored")));

    expect(versions.map((item) => [item.jobId, item.status])).toEqual([[next, "ready"]]);
  });

  it("publishes the collaborator's public page with the base résumé", async () => {
    await repo.reset("2026-12-01");
    await repo.reset("2026-12-02");

    const profile = await demoProfile();
    const [page] = await db.select().from(publicPages).where(eq(publicPages.profileId, profile.id));

    expect(page).toMatchObject({ slug: demoPublicSlug, enabled: true, resumeId: null });

    const [base] = await db
      .select({ status: resumes.status })
      .from(resumes)
      .where(and(eq(resumes.profileId, profile.id), eq(resumes.kind, "base")));

    expect(base.status).toBe("ready");
  });

  it("leaves the public page slug to a real profile that already owns it", async () => {
    await db.insert(organizations).values({ id: otherOrgId, name: "Outra", slug: "outra" });

    const [owner] = await db
      .insert(talentProfiles)
      .values({
        orgId: otherOrgId,
        personalEmail: "marina@example.com",
        name: "Marina Lopes",
        sponsoredUntil: "2027-01-01",
      })
      .returning({ id: talentProfiles.id });

    await db.insert(publicPages).values({ profileId: owner.id, slug: demoPublicSlug });

    await repo.reset("2026-12-01");

    const pages = await db.select().from(publicPages).where(eq(publicPages.slug, demoPublicSlug));

    expect(pages).toEqual([expect.objectContaining({ profileId: owner.id, enabled: false })]);
    expect(await demoProfile()).toBeDefined();
  });

  it("resets while the demo member has a session", async () => {
    await repo.reset("2026-12-01");

    const [member] = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.email, demoMemberEmail));

    await db
      .insert(authUser)
      .values({
        id: crypto.randomUUID(),
        name: "Conta Demo",
        email: demoMemberEmail,
        emailVerified: true,
      })
      .onConflictDoNothing({ target: authUser.email });

    const [user] = await db
      .select({ id: authUser.id })
      .from(authUser)
      .where(eq(authUser.email, demoMemberEmail));

    const sessionId = crypto.randomUUID();

    await db.insert(authSession).values({
      id: sessionId,
      userId: user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 3_600_000),
      memberId: member.id,
    });

    await expect(repo.reset("2026-12-02")).resolves.toBeUndefined();

    await db.delete(authSession).where(eq(authSession.id, sessionId));
  });
});
