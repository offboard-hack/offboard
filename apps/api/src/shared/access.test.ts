import {
  createPortalAbility,
  demoEmployeeEmail,
  demoMemberEmail,
  demoOrgId,
} from "@offboard/access";
import {
  demoEmployeeEmail as seededEmployeeEmail,
  demoMemberEmail as seededMemberEmail,
  demoOrgId as seededDemoOrgId,
} from "@offboard/db/demo-fixture";
import { describe, expect, it } from "vitest";

describe("portal abilities", () => {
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
    expect(demoMemberEmail).toBe(seededMemberEmail);
  });
});
