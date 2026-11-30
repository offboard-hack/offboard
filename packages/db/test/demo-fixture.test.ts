import { describe, expect, it } from "vitest";
import {
  demoCases,
  demoEmail,
  demoEquipment,
  demoExitSurveys,
  demoMembers,
  demoPreferences,
  demoProfileCase,
  demoResume,
  shiftDate,
} from "../src/demo.fixture.ts";

describe("demo fixtures", () => {
  it("shifts dates across month ends", () => {
    expect(shiftDate("2026-11-13", 0)).toBe("2026-11-13");
    expect(shiftDate("2026-11-30", 1)).toBe("2026-12-01");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("moves e-mails to the demo domain", () => {
    expect(demoEmail("camila.rocha@offboard.com")).toBe("camila.rocha@demo.off-board.xyz");
  });

  it("starts with the public demo member and keeps every e-mail on our domains", () => {
    expect(demoMembers[0]).toEqual({
      name: "Conta Demo",
      email: "demo@off-board.xyz",
      role: "admin",
    });
    expect(demoMembers.every((member) => member.email.endsWith("off-board.xyz"))).toBe(true);
    expect(demoCases.some((item) => item.name === demoProfileCase)).toBe(true);
    expect(demoResume.caseName).toBe(demoProfileCase);
    expect(demoPreferences.caseName).toBe(demoProfileCase);
  });

  it("links equipment and surveys only to demo cases and tags equipment as demo", () => {
    const names = new Set(demoCases.map((item) => item.name));

    expect(demoEquipment.every((item) => names.has(item.person))).toBe(true);
    expect(demoEquipment.every((item) => item.tag.startsWith("DEMO-"))).toBe(true);
    expect(demoExitSurveys.every((item) => names.has(item.caseName))).toBe(true);
  });
});
