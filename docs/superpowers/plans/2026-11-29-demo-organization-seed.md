# Demo Organization Seed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A filled demo organization that exists in every environment and goes back to its original state once a day (PR 1 of the demo account).

**Architecture:** A demo repository in `apps/api/src/features/demo/organization.ts` deletes and recreates every row of one fixed organization, drawing on the existing dev fixtures with dates shifted to today and e-mails moved to `demo.off-board.xyz`. `beforeDrain` calls it every 5 minutes and it only acts when the organization's `updated_at` São Paulo date is not today. No migration.

**Tech Stack:** TypeScript, Drizzle ORM, Postgres (pgvector image), Vitest, Elysia API.

**Spec:** `docs/superpowers/specs/2026-11-29-demo-account-design.md`

## Global Constraints

- Demo organization: id `00000000-0000-4000-8000-00000000de00`, slug `offboard-demo`, name `Empresa Demo`.
- Demo HR member: `demo@off-board.xyz`, role `rh`, name `Conta Demo`.
- Demo collaborator work e-mail (`employee_access.email`): `colaborador.demo@off-board.xyz`, on the `Marina Lopes` case.
- Every other e-mail the seed writes ends in `@demo.off-board.xyz` (team members, talent `personal_email`), so it never collides with the dev seed or a real person.
- Reset at most once per São Paulo calendar day (`saoPauloDate` from `apps/api/src/shared/sao-paulo-date.ts`).
- Reset touches no row outside the demo organization, apart from the demo-owned talent profile's own rows.
- Applications point at existing open catalog jobs (`jobs.closed_at is null`, newest `posted_at` first); the seed never inserts into `jobs` or `job_sources`.
- 100% coverage in `apps/api` (`apps/api/vitest.config.ts`); CI workflow unchanged; no code comments.

## Review Focus

- Organization already exists from a previous day with user edits (new cases, deleted tasks, edited résumé): after reset none of the edits survive and the original data is back. Test in Task 2.
- Another organization has cases, members and equipment: reset leaves every one of its rows intact. Test in Task 2.
- Empty jobs catalog (fresh prod-like DB): reset still succeeds and creates the profile without applications. Test in Task 2.
- Two drains in the same day: the second one does nothing (no delete, ids stay the same). Test in Task 3.
- An active demo member session exists when reset runs: reset must not fail on a foreign key from `auth_session` (deleting or keeping the member row is the builder's call, as long as reset succeeds). Test in Task 2.

---

### Task 1: Demo fixtures

**Files:**

- Create: `packages/db/src/demo.fixture.ts`
- Modify: `packages/db/package.json` (add `"./demo-fixture": "./src/demo.fixture.ts"` to `exports`)
- Test: `packages/db/test/demo-fixture.test.ts`

**Interfaces:**

- Produces:
  - `demoOrgId = "00000000-0000-4000-8000-00000000de00"`, `demoOrgSlug = "offboard-demo"`, `demoOrgName = "Empresa Demo"`
  - `demoMemberEmail = "demo@off-board.xyz"`, `demoEmployeeEmail = "colaborador.demo@off-board.xyz"`
  - `demoProfileCase = "Marina Lopes"`
  - `shiftDate(date: string, days: number): string` (adds days to a `YYYY-MM-DD`)
  - `demoAnchor = "2026-11-13"`: the fixture date treated as "today"; every fixture date shifts by `today - demoAnchor`
  - `demoEmail(email: string): string`: keeps the local part, replaces the domain with `demo.off-board.xyz`
  - `demoMembers: SeedTeamMember[]`: `{ name: "Conta Demo", email: demoMemberEmail, role: "rh" }` followed by `baseSeedTeamMembers` with `demoEmail` applied
  - `demoCases`: `baseSeedCases`; `demoEquipment`: `seedEquipment` (tags prefixed `DEMO-`); `demoExitSurveys`: `seedExitSurveys`; `demoResume`: the `seedResumes` entry for `demoProfileCase`; `demoPreferences`: the `seedTalentPreferences` entry for `demoProfileCase`
  - re-exports `seedIntegrations`, `seedPlans`

`packages/db` coverage excludes `*.fixture.ts`, so `shiftDate` and `demoEmail` are tested here only for correctness.

- [ ] **Step 1: Write the failing tests**

```ts
it("shifts dates across month ends", () => {
  expect(shiftDate("2026-11-13", 0)).toBe("2026-11-13");
  expect(shiftDate("2026-11-30", 1)).toBe("2026-12-01");
  expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
});

it("moves e-mails to the demo domain", () => {
  expect(demoEmail("camila.rocha@offboard.com")).toBe("camila.rocha@demo.off-board.xyz");
});

it("starts with the public demo member and keeps every e-mail on our domains", () => {
  expect(demoMembers[0]).toEqual({ name: "Conta Demo", email: "demo@off-board.xyz", role: "rh" });
  expect(demoMembers.every((m) => m.email.endsWith("off-board.xyz"))).toBe(true);
  expect(demoCases.some((c) => c.name === demoProfileCase)).toBe(true);
  expect(demoResume.caseName).toBe(demoProfileCase);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/demo-fixture.test.ts --root packages/db`
Expected: FAIL, module `../src/demo.fixture.ts` not found.

- [ ] **Step 3: Implement `packages/db/src/demo.fixture.ts` with the interface above and add the export**

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run test/demo-fixture.test.ts --root packages/db`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/demo.fixture.ts packages/db/package.json packages/db/test/demo-fixture.test.ts
git commit -m "feat(db): demo organization fixtures"
```

### Task 2: Demo organization reset

**Files:**

- Create: `apps/api/src/features/demo/organization.ts`
- Modify: `apps/api/src/repositories.ts` (add `demoOrganization: createDemoOrganizationRepository(db)`)
- Test: `apps/api/src/features/demo/organization.test.ts`

**Interfaces:**

- Consumes: everything from Task 1 via `@offboard/db/demo-fixture`; `emptyEmployeePlan` from `@offboard/employee`; `seedAutomationRules` from `@offboard/db/automation-rules`.
- Produces: `createDemoOrganizationRepository(db: Database)` returning
  - `reset(today: string): Promise<void>`: in one transaction, deletes every row of the demo organization, then upserts the organization row (`updated_at = now()`), and inserts:
    - `demoMembers` in `team_members`;
    - each `demoCases` case with its tasks and subtasks, every `deadline` and `dueDate` shifted by `today - demoAnchor`;
    - `demoEquipment` (shifted `scheduledDate`) and `demoExitSurveys` linked by case name;
    - `employee_access` for the `demoProfileCase` case: `email = demoEmployeeEmail`, `plan = emptyEmployeePlan`, `careerSponsoredUntil = today + 120 days`;
    - one `talent_profiles` row for that case (`personal_email = demoEmail` of the fixture's, `sponsoredUntil = today + 120`, terms accepted and signed in now), its base résumé and suggestions from `demoResume`, its `demoPreferences`, and up to 3 `applications` (statuses `sent`, `in_review`, `interview`, each with the `application_events` for every stage up to it, as `seedDatabase` builds them) on the newest open catalog jobs;
    - `seedIntegrations`, the default automation rules, and an active `platinum-premium` subscription from `today` to `today + 1 year`.
  - `lastResetDay(): Promise<string | null>`: São Paulo date of the demo organization's `updated_at`, or `null` when it does not exist.

Delete order is the builder's call; the tables with `org_id` without cascade (`offboarding_cases`, `talent_profiles`, `team_members`, `equipment`, `integrations`, `subscriptions` and the rest that use `orgIdColumn`) must be cleared before anything that blocks them.

- [ ] **Step 1: Write the failing tests** (DB-backed, same setup as `features/demo/demo.test.ts`)

```ts
it("creates the demo organization with today's dates", async () => {
  await repo.reset("2026-12-01");
  expect(await repo.lastResetDay()).toBe(saoPauloDate(new Date()));
  // demo member exists with role rh; Marina Lopes case deadline is shiftDate(fixtureDeadline, 18)
  // employee_access for colaborador.demo@off-board.xyz exists on that case
  // talent profile has 1 base résumé and preferences
});

it("puts edits back and leaves other organizations alone", async () => {
  await repo.reset("2026-12-01");
  // insert an extra case into the demo org, delete one demo task, edit the résumé content,
  // insert a case + team member + equipment into another org
  await repo.reset("2026-12-02");
  // demo case count equals demoCases.length, the deleted task is back, résumé matches demoResume
  // the other org's case, member and equipment are unchanged
});

it("creates no applications when the catalog has no open jobs", async () => {
  await repo.reset("2026-12-01");
  // profile exists, applications count is 0
});

it("applies to the newest open catalog jobs", async () => {
  // insert 4 open jobs and 1 closed job
  await repo.reset("2026-12-01");
  // 3 applications, none on the closed job, all on the 3 newest
});

it("resets while the demo member has a session", async () => {
  await repo.reset("2026-12-01");
  // insert auth_user + auth_session with member_id of the demo member
  await expect(repo.reset("2026-12-02")).resolves.toBeUndefined();
});

it("reports no reset day before the organization exists", async () => {
  expect(await repo.lastResetDay()).toBeNull();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/features/demo/organization.test.ts --root apps/api`
Expected: FAIL, module `./organization.js` not found.

- [ ] **Step 3: Implement `createDemoOrganizationRepository` and register it in `repositories.ts`**

- [ ] **Step 4: Run to verify they pass**

Run: `TZ=UTC npx vitest run src/features/demo/organization.test.ts --root apps/api`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/features/demo/organization.ts apps/api/src/features/demo/organization.test.ts apps/api/src/repositories.ts
git commit -m "feat(api): reset a filled demo organization"
```

### Task 3: Daily reset in the drain

**Files:**

- Modify: `apps/api/src/app.ts` (`beforeDrain`, around line 541)
- Modify: `packages/db/src/seed.ts` (after `seedDatabase(db)`, run the demo reset so local dev has it)
- Test: `apps/api/src/features/background/drain.test.ts`

**Interfaces:**

- Consumes: `repos.demoOrganization.reset` and `lastResetDay` from Task 2.

- [ ] **Step 1: Write the failing tests**

```ts
it("creates the demo organization on the first drain and leaves it alone the rest of the day", async () => {
  await drain();
  const first = await caseIdsOf(demoOrgId);
  expect(first.length).toBeGreaterThan(0);
  await drain();
  expect(await caseIdsOf(demoOrgId)).toEqual(first);
});

it("keeps draining when the demo reset fails", async () => {
  // make reset throw (e.g. a repos stub), assert the queued job still runs
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `TZ=UTC npx vitest run src/features/background/drain.test.ts --root apps/api`
Expected: FAIL, no demo cases after drain.

- [ ] **Step 3: In `beforeDrain`, when `await repos.demoOrganization.lastResetDay()` differs from `saoPauloDate(new Date())`, call `reset(saoPauloDate(new Date()))`, wrapped in `.catch(logFailure("demo organization reset failed"))`. In `seed.ts`, call the same reset after `seedDatabase`.**

`packages/db` cannot import from `apps/api`; if that blocks the `seed.ts` call, run the reset from the API's local server start instead and say so in the PR.

- [ ] **Step 4: Run the full API suite with coverage**

Run: `TZ=UTC npm test -w @offboard/api`
Expected: all pass, 100% coverage.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/app.ts apps/api/src/features/background/drain.test.ts packages/db/src/seed.ts
git commit -m "feat(api): reset the demo organization once a day"
```
