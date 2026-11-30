# Demo Sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone can enter the demo company's HR portal with one click, and nothing they do there reaches the outside world (PR 2 of the demo account).

**Architecture:** The demo member becomes `admin` so every portal page renders, while the API swaps in a restricted ability for any member of the demo organization: reads everywhere, offboarding work allowed, everything that manages team, integrations, billing or sends invites refused with a demo message. Sign-in codes for demo-org addresses are never e-mailed; the public demo address gets a fixed code that the web button submits for the visitor. Automation actions that leave the system (Slack, e-mail, webhook) succeed as no-ops for the demo organization.

**Tech Stack:** TypeScript, Elysia, better-auth `emailOTP`, CASL (`@offboard/access`), React + TanStack Router, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-demo-account-design.md` (PR 1 shipped as #244)

## Global Constraints

- Demo organization id `00000000-0000-4000-8000-00000000de00`; demo member e-mail `demo@off-board.xyz`.
- Fixed demo sign-in code: `246810` (public by design; it is printed nowhere but sent by the button).
- Demo refusal body: `403 { "error": "Indisponível na conta demo", "code": "demo" }`.
- Button copy: `Testar com a conta demo`. Landing link target: `https://app.off-board.xyz/entrar?demo=1`.
- No code e-mail is ever sent for an address whose member or collaborator grant belongs to the demo organization.
- Real organizations keep exactly today's behaviour (same abilities, same code flow, same per-e-mail cap).
- 100% coverage (`apps/api` and the `apps/web` include list); CI workflow unchanged; no code comments.

## Review Focus

- Someone creates a demo offboarding with a real person's e-mail, then requests a collaborator code for it: no e-mail is sent. Test in Task 3.
- Two visitors click the demo button at the same moment: both end up signed in (the second one may need the single retry). Test in Task 4.
- A real `rh` member of another organization still cannot read Team or Integrations: the demo ability must not leak into `createPortalAbility`. Test in Task 1.
- A demo member calls a refused route from a script without the web origin header: still 403 with the demo body, never a 2xx. Test in Task 1.
- Someone types `demo@off-board.xyz` with a wrong code three times: the next button click still signs in (a new code request resets the attempts). Test in Task 3.

---

### Task 1: Demo ability and refusals

**Files:**

- Modify: `packages/access/src/index.ts`
- Modify: `apps/api/src/shared/access.ts`
- Modify: `apps/api/src/features/employee/routes.ts` (`POST /employee-access/:caseId/invite`), `apps/api/src/features/talent/routes.ts` (`POST` and `PATCH /offboardings/:id/talent-access`): permit becomes `["create", "Invite"]`
- Modify: `packages/db/src/demo.fixture.ts` (`demoMembers[0].role` becomes `"admin"`) and the two PR 1 tests that assert `role: "rh"`
- Test: `apps/api/src/shared/access.test.ts` (new; `packages/access` has no test runner, so its abilities are tested from the API), `apps/api/src/app.test.ts`

**Interfaces:**

- Produces: in `@offboard/access`
  - `PortalPermission` subject union gains `"Invite"`; `createPortalAbility` gives `create Invite` to `admin` (already via `manage all`) and `rh`.
  - `createDemoAbility(): MongoAbility<PortalPermission>`: `read all`, `create`/`update` `Offboarding`, nothing on `Invite`, nothing beyond read on `Team`, `Integrations`, `Billing`.
  - `demoOrgId = "00000000-0000-4000-8000-00000000de00"`
- `portalAccess` uses `createDemoAbility()` when `principal.orgId === demoOrgId`, otherwise today's ability. When the demo ability refuses, it answers the demo refusal body instead of `{ error: "Forbidden" }`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/shared/access.test.ts
it("lets the demo ability read everything and work on offboardings only", () => {
  const demo = createDemoAbility();
  expect(demo.can("read", "Team")).toBe(true);
  expect(demo.can("read", "Integrations")).toBe(true);
  expect(demo.can("update", "Offboarding")).toBe(true);
  expect(demo.can("manage", "Team")).toBe(false);
  expect(demo.can("manage", "Integrations")).toBe(false);
  expect(demo.can("manage", "Billing")).toBe(false);
  expect(demo.can("create", "Invite")).toBe(false);
});

it("keeps rh unable to read team and integrations and able to invite", () => {
  const rh = createPortalAbility("rh");
  expect(rh.can("read", "Team")).toBe(false);
  expect(rh.can("read", "Integrations")).toBe(false);
  expect(rh.can("create", "Invite")).toBe(true);
});

// apps/api/src/app.test.ts, "demo organization" describe, demo member signed in as admin
it("lets the demo member read every portal area", async () => {
  // GET /team, /integrations, /automation-rules, /billing/... → 200
});

it("refuses team, integrations, billing and invites to the demo member with the demo message", async () => {
  // POST /team (invite member), PUT /integrations/..., POST /automation-rules,
  // POST billing checkout, POST /employee-access/:caseId/invite
  // each → 403 { error: "Indisponível na conta demo", code: "demo" }
  // the same POST /team without the origin header → 403 with the same body
});

it("still lets the demo member create and update offboardings", async () => {
  // POST /offboardings → 201, PATCH /tasks/:id/status → 200
});

it("still lets a real rh member invite a collaborator", async () => {
  // existing invite test keeps passing; add one assertion if none covers rh
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `TZ=UTC npx vitest run src/shared/access.test.ts src/app.test.ts -t "demo|rh" --root apps/api`
Expected: FAIL, `createDemoAbility` is not exported; demo member gets `{ error: "Forbidden" }` or 2xx.

- [ ] **Step 3: Implement the ability, the `Invite` subject on the two routes, and the demo branch in `portalAccess`; switch the demo member fixture to `admin`**

- [ ] **Step 4: Run to verify they pass**

Run: the two commands of Step 2.
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: restrict the demo organization to reading and offboarding work"
```

### Task 2: Outbound automation actions are no-ops in the demo

**Files:**

- Modify: `apps/api/src/features/automation-rules/engine.ts` (`runAction`)
- Test: `apps/api/src/features/automation-rules/engine.test.ts`

**Interfaces:**

- Consumes: `demoOrgId` from `@offboard/access`.

- [ ] **Step 1: Write the failing test**

```ts
it("succeeds without calling out for slack, e-mail and webhook actions in the demo organization", async () => {
  // rule with three actions (slack webhookUrl, email to, webhook url pointing at a local receiver),
  // context.orgId = demoOrgId, emailEnabled → true
  // result.errors → []; the local receiver got no request
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `TZ=UTC npx vitest run src/features/automation-rules/engine.test.ts --root apps/api`
Expected: FAIL, the receiver got a request.

- [ ] **Step 3: In `runAction`, return `succeed()` for `slack`, `email` and `webhook` when `context.orgId === demoOrgId`**

- [ ] **Step 4: Run to verify it passes**

Run: the command of Step 2. Expected: PASS

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(api): keep demo automations from calling out"
```

### Task 3: Demo codes are fixed and never e-mailed

**Files:**

- Modify: `packages/access/src/index.ts` (add `demoMemberEmail = "demo@off-board.xyz"`, `demoSignInCode = "246810"`)
- Modify: `apps/api/src/features/auth/auth.ts`
- Test: `apps/api/src/features/auth/auth.test.ts`

**Interfaces:**

- Consumes: `demoOrgId`, `demoMemberEmail`, `demoSignInCode` from `@offboard/access`.
- `emailOTP` gets `generateOTP` returning `demoSignInCode` for `demoMemberEmail` and the default 6-digit generator otherwise.
- `findEmployee` also selects `orgId` (via `employeeAccess.orgId`); `sendVerificationOTP` sends nothing when the resolved member's or grant's `orgId` is `demoOrgId`.
- `codeRequestsExceeded` returns `false` for `demoMemberEmail`.

- [ ] **Step 1: Write the failing tests**

```ts
it("signs the demo member in with the fixed code and sends no e-mail", async () => {
  // POST send-verification-otp { email: "demo@off-board.xyz" } → 200; sendCode not called
  // POST sign-in/email-otp { email, otp: "246810" } → 200 with a member session for the demo member
});

it("lets the demo address ask for a code more than five times in a row", async () => {
  // 7 requests within the window → all 200
});

it("signs in after three wrong codes once a new code is requested", async () => {
  // request, 3× wrong otp (last → 403/400), request again, sign in with 246810 → 200
});

it("sends no code to a collaborator of the demo organization", async () => {
  // employee_access row in the demo org with email "real.person@example.com"
  // employee-audience send-verification-otp for it → 200, sendCode not called
});

it("still e-mails codes to members and collaborators of other organizations", async () => {
  // existing tests cover it; assert sendCode was called once for a real member
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `TZ=UTC npx vitest run src/features/auth/auth.test.ts --root apps/api`
Expected: FAIL, sendCode called for the demo address and the sixth request gets 429.

- [ ] **Step 3: Implement the three auth changes**

- [ ] **Step 4: Run to verify they pass**

Run: the command of Step 2. Expected: PASS

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(api): fixed sign-in code for the demo account, no e-mail for demo addresses"
```

### Task 4: "Testar com a conta demo" on /entrar and the landing

**Files:**

- Create: `apps/web/src/features/sign-in/demo-sign-in.ts`
- Modify: `apps/web/src/features/sign-in/sign-in-page.tsx`, `apps/web/src/app/routes/entrar.tsx` (search param `demo: z.literal("1").optional().catch(undefined)`)
- Modify: `apps/web/vitest.config.ts` (add `src/features/sign-in/demo-sign-in.ts` to `coverage.include`)
- Modify: `apps/web/src/features/landing/recolocacao/index.html` (a `Testar com a conta demo` link next to the hero call to action and in the footer links, href `https://app.off-board.xyz/entrar?demo=1`)
- Test: `apps/web/src/features/sign-in/demo-sign-in.test.ts`

**Interfaces:**

- Consumes: `demoMemberEmail`, `demoSignInCode` from `@offboard/access`.
- Produces: `signInAsDemo(client: { request(email: string): Promise<void>; verify(email: string, otp: string): Promise<string | undefined> }): Promise<string | undefined>`: requests then verifies; when verify returns an error message, requests and verifies once more; returns `undefined` on success or the last error message.
- `SignInPage` gets `demo?: boolean`; it renders a secondary `Testar com a conta demo` button under the code form that runs `signInAsDemo` with the page's existing `requestMemberCode`/`verifyMemberCode`, shows the returned message on failure, and on success does what `onSignedIn` does today. When `demo` is true it runs once on mount.

- [ ] **Step 1: Write the failing tests**

```ts
it("signs in with the demo address and fixed code", async () => {
  // fake client records calls; verify resolves undefined
  // → undefined; calls: request("demo@off-board.xyz"), verify("demo@off-board.xyz", "246810")
});

it("retries once when the first code was already used", async () => {
  // verify returns "Código inválido..." then undefined → undefined, two requests, two verifies
});

it("gives up after the second failure with its message", async () => {
  // verify always returns "x" → "x", two verifies
});

it("reports a request failure", async () => {
  // request rejects with Error("Muitas tentativas...") → "Muitas tentativas..."
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/features/sign-in/demo-sign-in.test.ts --root apps/web`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `signInAsDemo`, the button and auto-run in `SignInPage`, the `demo` search param, the coverage entry and the landing links**

The landing HTML is served by the app with `https://app.off-board.xyz/` rewritten to `/` (`routes/index.tsx`), so the new links need no extra handling there.

- [ ] **Step 4: Run web tests with coverage and the full API suite**

Run: `npm test -w @offboard/web` and `TZ=UTC npm test -w @offboard/api` and `npm run lint`
Expected: all pass, 100% coverage.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(web): one-click demo sign-in on /entrar and the landing"
```
