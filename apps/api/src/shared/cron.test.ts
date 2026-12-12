import { describe, expect, it } from "vitest";
import { cronMatcher, type CronTime } from "./cron.js";

const monday: CronTime = { minute: 0, hour: 9, dayOfMonth: 14, month: 12, dayOfWeek: 1 };

function matches(expression: string, time: Partial<CronTime> = {}) {
  return cronMatcher(expression)?.({ ...monday, ...time });
}

describe("cronMatcher", () => {
  it("matches wildcards, single values, lists, ranges and steps", () => {
    expect(matches("* * * * *")).toBe(true);
    expect(matches("0 9 * * *")).toBe(true);
    expect(matches("0 9 * * *", { minute: 1 })).toBe(false);
    expect(matches("0 9 * * *", { hour: 10 })).toBe(false);
    expect(matches("0,30 9 * * *", { minute: 30 })).toBe(true);
    expect(matches("0,30 9 * * *", { minute: 15 })).toBe(false);
    expect(matches("0 8-18 * * *", { hour: 18 })).toBe(true);
    expect(matches("0 8-18 * * *", { hour: 19 })).toBe(false);
    expect(matches("*/15 * * * *", { minute: 45 })).toBe(true);
    expect(matches("*/15 * * * *", { minute: 50 })).toBe(false);
    expect(matches("10-40/10 * * * *", { minute: 30 })).toBe(true);
    expect(matches("10-40/10 * * * *", { minute: 35 })).toBe(false);
    expect(matches("10-40/10 * * * *", { minute: 50 })).toBe(false);
    expect(matches("0 9 * 12 *")).toBe(true);
    expect(matches("0 9 * 1-11 *")).toBe(false);
  });

  it("ignores surrounding and repeated whitespace", () => {
    expect(matches("  0   9 *\t* *  ")).toBe(true);
  });

  it("matches the day of the month or the day of the week alone", () => {
    expect(matches("0 9 14 * *")).toBe(true);
    expect(matches("0 9 15 * *")).toBe(false);
    expect(matches("0 9 * * 1-5")).toBe(true);
    expect(matches("0 9 * * 1-5", { dayOfWeek: 6 })).toBe(false);
    expect(matches("0 9 1-31 * 2")).toBe(false);
    expect(matches("0 9 15 * 0-6")).toBe(false);
  });

  it("matches either day field when both are restricted", () => {
    expect(matches("0 9 1 * 1")).toBe(true);
    expect(matches("0 9 14 * 5")).toBe(true);
    expect(matches("0 9 1 * 5")).toBe(false);
  });

  it("treats 7 as Sunday", () => {
    expect(matches("0 9 * * 7", { dayOfWeek: 0 })).toBe(true);
    expect(matches("0 9 * * 0", { dayOfWeek: 0 })).toBe(true);
    expect(matches("0 9 * * 7")).toBe(false);
    expect(matches("0 9 * * 1-7", { dayOfWeek: 0 })).toBe(true);
  });

  it.each([
    "",
    "0 9 * *",
    "0 9 * * * *",
    "60 9 * * *",
    "0 24 * * *",
    "0 9 0 * *",
    "0 9 32 * *",
    "0 9 * 0 *",
    "0 9 * 13 *",
    "0 9 * * 8",
    "30-10 9 * * *",
    "*/0 9 * * *",
    "5/15 9 * * *",
    "0 9 * * MON",
    "0 9 * JAN *",
    "0, 9 * * *",
    "0 9 * * 1-",
    "-1 9 * * *",
    "100 9 * * *",
    "@daily",
    "a b c d e",
  ])("does not parse %j", (expression) => {
    expect(cronMatcher(expression)).toBeUndefined();
  });
});
