import {
  createDemoAbility,
  createPortalAbility,
  demoEmployeeEmail,
  demoOrgId,
} from "@offboard/access";
import {
  demoEmployeeEmail as seededEmployeeEmail,
  demoOrgId as seededDemoOrgId,
} from "@offboard/db/demo-fixture";
import { describe, expect, it } from "vitest";

describe("portal abilities", () => {
  it("lets the demo ability read everything and work on offboardings only", () => {
    const demo = createDemoAbility();

    expect(demo.can("read", "Team")).toBe(true);
    expect(demo.can("read", "Integrations")).toBe(true);
    expect(demo.can("read", "Billing")).toBe(true);
    expect(demo.can("create", "Offboarding")).toBe(true);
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
    expect(createPortalAbility("admin").can("create", "Invite")).toBe(true);
    expect(createPortalAbility("gestor").can("create", "Invite")).toBe(false);
  });

  it("names the same demo organization as the seed", () => {
    expect(demoOrgId).toBe(seededDemoOrgId);
    expect(demoEmployeeEmail).toBe(seededEmployeeEmail);
  });
});
