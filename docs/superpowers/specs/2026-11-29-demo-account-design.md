# Demo Account Design

## Why

Someone who comes from the landing to try the product today creates an empty company at `/cadastro` and sees nothing happen until they add offboardings by hand. The collaborator side (résumé, career plan, applications) only opens through an HR invite. The goal is for anyone to get in within seconds and interact with the whole platform.

Samuel, 2026-11-29: a single public e-mail that lands in an already-filled company; "it's just so people can test the platform".

## Goals

- A public e-mail, `demo@off-board.xyz`, that signs in to the HR portal without receiving any e-mail.
- The demo company comes filled: offboardings in different phases, equipment and returns, feedback, a team, and a collaborator with a résumé, preferences, career plan and applications.
- A "Ver como colaborador" button in the demo company's portal that opens the demo collaborator's portal without an invite.
- The data goes back to its original state once a day.

## Non-goals

- A copy of the company per visitor: everyone shares the same company.
- Changes to the normal `/cadastro` or to real companies.

## Anti-goals

- The public account used to e-mail third parties, fire webhooks at arbitrary URLs, or create cost (AI Apply/Browserbase, AbacatePay checkout, AI beyond the limits that already exist).
- Touching data or sessions of any other company.

## Approaches considered

- **A. Sample data in every company created at sign-up:** everyone gets their own copy, but it is the most work and mixes fictional data into real accounts.
- **B. One shared demo company behind a public e-mail (chosen):** zero friction and a single data set to maintain. One tester can change what another is looking at; acceptable with a daily reset, since the audience is only people trying the product.
- **C. Only a getting-started checklist in the empty portal:** small, but does not solve seeing something interesting right away.

## Design

### Sign-in

- `demo@off-board.xyz` is a member (role `rh`) of a demo organization created by the seed.
- In `emailOTP`, `generateOTP` returns a fixed code for that e-mail, and `sendVerificationOTP` sends nothing to it.
- The per-e-mail code request cap (`codeRequestsPerEmail`) does not apply to the demo e-mail; better-auth's per-IP rate limit still does.
- On `/entrar` and on the landing, a "Testar com a conta demo" button requests the code and signs in right after, with nothing to type. Requesting and using the code in one click narrows the race between two people signing in at once (better-auth deletes the code after use); a retry resolves a collision.
- The fixed code and the demo e-mail are constants in code, not secrets: the account is public by definition.

### Ver como colaborador

- The seed creates a case with collaborator access for `colaborador.demo@off-board.xyz`, linked to a talent profile with a résumé, preferences and applications.
- Same fixed-code, no-send rule for the collaborator audience.
- The button shows only to members of the demo organization. It signs in the demo collaborator (separate cookie, already in place since #163) and opens `/colaborador`.

### Seed and reset

- `seedDemoOrganization(db)` in `packages/db`, reusing the dev seed fixtures but scoped to the demo organization and idempotent: it deletes only the demo organization's rows (and the demo collaborator's) and recreates them.
- Reset once a day inside `beforeDrain` (5-minute cron): it runs when the São Paulo date of the last reset differs from today, tracked in a simple row. The first run in production creates the organization.
- In dev, `seedDatabase` also calls the demo seed so the button works locally.

### Restrictions in the demo organization

The API answers 403 with a friendly message ("Indisponível na conta demo") when the member or collaborator belongs to the demo organization and tries to:

- invite or remove team members, or invite collaborators;
- save integration config (Slack token, webhook URLs) or an automation rule with a webhook/e-mail action;
- start AI Apply or a payment checkout (Carreira Pro, co-pay, company plan);
- delete the account or the organization.

Checklist actions that send e-mail or call a webhook run as no-ops in the demo organization. Everything else (creating and editing offboardings, tasks, equipment, CSV import, editing the résumé, preferences) works normally.

### UI

- The demo organization's portal shows a top banner: "Conta demo · os dados voltam ao original todo dia" + "Ver como colaborador".
- Buttons that hit the restrictions above stay visible; clicking shows the demo-unavailable message.

## Deliverables (one PR each)

1. Demo organization seed + daily reset.
2. Demo HR sign-in (fixed code, no send, no per-e-mail cap) + button on `/entrar` and the landing + API restrictions.
3. Demo collaborator + "Ver como colaborador" button + portal banner.

## Left to the builder

- The exact sample data, drawn from the existing fixtures.
- The final list of restricted routes, checked route by route in `app.ts`.
- Where the last reset date is stored.
