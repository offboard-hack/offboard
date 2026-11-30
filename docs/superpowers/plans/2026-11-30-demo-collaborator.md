# Demo Collaborator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From the demo company's HR portal, one click opens the demo collaborator's portal, and a banner tells testers the data resets daily and what is blocked (PR 3 of the demo account).

**Architecture:** The seeded `colaborador.demo@off-board.xyz` grant gets the same fixed code as the demo HR member, in the employee audience only and only while that grant belongs to the demo organization. The talent access guard, which every collaborator and talent route passes through, refuses the routes that cost money, reach real employers or publish the profile when the profile belongs to the demo organization. The portal shows a banner with a "Ver como colaborador" button for demo members.

**Tech Stack:** TypeScript, Elysia, better-auth `emailOTP`, React + TanStack Router, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-demo-account-design.md` (PR 1 #244, PR 2 #245 shipped)

## Global Constraints

- Demo collaborator e-mail `colaborador.demo@off-board.xyz`; fixed code `246810`; demo org id `00000000-0000-4000-8000-00000000de00`.
- Demo refusal body: `403 { "error": "Indisponível na conta demo", "code": "demo" }`.
- Refused for a demo-org talent profile: `POST /me/jobs/:jobId/ai-apply`, `POST /me/ai-applications/:id/confirm`, `POST /me/ai-applications/:id/run`, `POST /me/plan/checkout`, `POST /me/plan/copay-checkout`, `POST /me/plan/copay-cancel`, `POST /me/plan/cancel`, `DELETE /me`, `PUT /me/search-consent`.
- Banner copy: `Conta demo · os dados voltam ao original todo dia. Convites, integrações, cobranças e exclusões ficam bloqueados.`; button `Ver como colaborador`.
- Real organizations and profiles keep exactly today's behaviour.
- 100% coverage (`apps/api` and the `apps/web` include list); CI workflow unchanged; no code comments.

## Review Focus

- A visitor sets `colaborador.demo@off-board.xyz` on a case of a real organization through signup + HR portal: the fixed code must not work there (grant org check). Test in Task 1.
- The demo collaborator calls AI Apply directly from a script: 403 with the demo body, nothing queued. Test in Task 1.
- The demo collaborator still reads and edits the résumé, preferences and manual applications: 2xx. Test in Task 1.
- A real collaborator of another org can still start AI Apply and checkout as before: existing tests keep passing.
- A demo HR visitor clicks "Ver como colaborador" twice quickly: one collaborator session, landing on `/colaborador`. Covered by `signInAsDemo`'s single retry.

---

### Task 1: Demo collaborator sign-in and talent refusals

**Files:**

- Modify: `packages/access/src/index.ts` (add `demoEmployeeEmail = "colaborador.demo@off-board.xyz"`)
- Modify: `apps/api/src/features/auth/auth.ts` (`generateOTP` and `codeRequestsExceeded`)
- Modify: `apps/api/src/shared/talent-access.ts` (demo refusal after `me` is resolved, for both the collaborator and the talent branches)
- Test: `apps/api/src/app.test.ts`, `apps/api/src/shared/access.test.ts` (equality with the seed's `demoEmployeeEmail`)

**Interfaces:**

- `generateOTP` returns `demoSignInCode` when either (member audience, resolved member in demo org, e-mail `demoMemberEmail`) or (employee audience, resolved grant in demo org, e-mail `demoEmployeeEmail`).
- `codeRequestsExceeded` returns `false` for both demo addresses.
- `talentAccess` refuses the Global Constraints routes (method + path without the `/api` prefix, `:param` segments matching any id) with the demo body when `me.orgId === demoOrgId`.

- [ ] **Step 1: Write the failing tests**

```ts
it("signs the demo collaborator in with the fixed code and sends no e-mail", async () => {
  // employee audience: send for demoEmployeeEmail → 200, codes has no entry;
  // sign in with demoSignInCode → 200; GET /employee/session → 200
});

it("does not accept the fixed code for the demo collaborator address outside the demo organization", async () => {
  // employee_access in defaultOrgId with email demoEmployeeEmail (after clearing the demo org)
  // employee send + sign in with 246810 → not 200; restore the demo org afterwards
});

it("refuses AI Apply, checkout, account deletion and search consent to the demo collaborator", async () => {
  // signed in as demo collaborator: each Global Constraints route → 403 demo body
});

it("lets the demo collaborator work on the résumé and preferences", async () => {
  // GET /me/resume → 200, PATCH /me/preferences (or the existing preferences route) → 200
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `TZ=UTC npx vitest run src/app.test.ts src/shared/access.test.ts -t "demo" --root apps/api`
Expected: FAIL, sign-in with 246810 rejected and AI Apply not refused.

- [ ] **Step 3: Implement the three changes**

- [ ] **Step 4: Run to verify they pass, then the full API suite**

Run: the command of Step 2, then `TZ=UTC npm test -w @offboard/api`.
Expected: PASS, 100% coverage.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(api): demo collaborator sign-in with paid and public actions refused"
```

### Task 2: Banner and "Ver como colaborador"

**Files:**

- Modify: `apps/web/src/features/sign-in/demo-sign-in.ts` (`signInAsDemo(client, email = demoMemberEmail)`)
- Modify: `apps/web/src/features/employee/login.tsx` (export `verifyEmployeeCode`)
- Create: `apps/web/src/app/demo-banner.tsx`
- Modify: `apps/web/src/app/portal.tsx` (render `DemoBanner` above the outlet when `principal.orgId === demoOrgId`)
- Test: `apps/web/src/features/sign-in/demo-sign-in.test.ts`

**Interfaces:**

- Consumes: `demoEmployeeEmail`, `demoOrgId` from `@offboard/access`; `requestEmployeeCode` from `features/employee/auth`.
- `DemoBanner` shows the banner copy and a `Ver como colaborador` button that runs `signInAsDemo({ request: requestEmployeeCode, verify: verifyEmployeeCode }, demoEmployeeEmail)`, then `notifySessionChange()` and `window.location.assign("/colaborador")`; on failure it shows the returned message.

- [ ] **Step 1: Write the failing test**

```ts
it("signs in with the given demo address", async () => {
  // signInAsDemo(client, "colaborador.demo@off-board.xyz")
  // → calls request/verify with that address and 246810
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/features/sign-in/demo-sign-in.test.ts --root apps/web`
Expected: FAIL, the request used `demo@off-board.xyz`.

- [ ] **Step 3: Implement the parameter, the banner and its placement**

- [ ] **Step 4: Web tests, lint, and a browser check on a local stack** (demo HR → banner → "Ver como colaborador" → `/colaborador` shows Marina's journey)

Run: `npm test -w @offboard/web` and `npm run lint`. Expected: pass, 100% coverage.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(web): demo banner with a one-click collaborator view"
```
