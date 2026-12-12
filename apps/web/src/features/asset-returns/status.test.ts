import { expect, it } from "vitest";
import { getTrackingStatus } from "./status";

const inTransit = { delivered: false, lastUpdate: "2026-12-01T12:00:00.000Z" };

it("shows no tracking for a task without a code", () => {
  expect(getTrackingStatus(null, undefined, false)).toBe("none");
  expect(getTrackingStatus(null, inTransit, true)).toBe("none");
});

it("shows loading only while the lookup is still running", () => {
  expect(getTrackingStatus("AA123456789BR", undefined, false)).toBe("loading");
});

it("shows unavailable when the lookup settles without tracking data", () => {
  expect(getTrackingStatus("AA123456789BR", null, true)).toBe("unavailable");
  expect(getTrackingStatus("AA123456789BR", undefined, true)).toBe("unavailable");
});

it("reads the shipment state from the tracking data", () => {
  expect(getTrackingStatus("AA123456789BR", { delivered: true, lastUpdate: "" }, true)).toBe(
    "delivered",
  );
  expect(getTrackingStatus("AA123456789BR", inTransit, true)).toBe("transit");
  expect(getTrackingStatus("AA123456789BR", { delivered: false, lastUpdate: "" }, true)).toBe(
    "waiting",
  );
});
