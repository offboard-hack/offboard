import { describe, expect, it } from "vitest";
import { discardBody, readCapped } from "./response-body.js";

const encoder = new TextEncoder();

function failingCancel(chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
    },
    cancel() {
      throw new Error("cancel failed");
    },
  });
}

describe("readCapped", () => {
  it("returns null past the cap even when cancelling the stream fails", async () => {
    expect(await readCapped(failingCancel(["abc", "def"]), 4)).toBeNull();
  });
});

describe("discardBody", () => {
  it("ignores a body that fails to cancel", async () => {
    await expect(discardBody(new Response(failingCancel(["x"])))).resolves.toBeUndefined();
  });
});
