import { describe, expect, it } from "vitest";
import { signInAsDemo } from "./demo-sign-in";

function fakeClient(verifyResults: (string | undefined)[], requestError?: Error | string) {
  const calls: string[] = [];

  return {
    calls,
    client: {
      async request(email: string) {
        calls.push(`request ${email}`);

        if (requestError !== undefined) throw requestError;
      },
      async verify(email: string, otp: string) {
        calls.push(`verify ${email} ${otp}`);

        return verifyResults.shift();
      },
    },
  };
}

describe("signInAsDemo", () => {
  it("signs in with the demo address and fixed code", async () => {
    const { calls, client } = fakeClient([undefined]);

    expect(await signInAsDemo(client)).toBeUndefined();
    expect(calls).toEqual(["request demo@off-board.xyz", "verify demo@off-board.xyz 246810"]);
  });

  it("retries once when the first code was already used", async () => {
    const { calls, client } = fakeClient(["Código inválido ou expirado.", undefined]);

    expect(await signInAsDemo(client)).toBeUndefined();
    expect(calls).toHaveLength(4);
  });

  it("gives up after the second failure with its message", async () => {
    const { calls, client } = fakeClient(["primeiro", "segundo"]);

    expect(await signInAsDemo(client)).toBe("segundo");
    expect(calls).toHaveLength(4);
  });

  it("reports a request failure", async () => {
    const { client } = fakeClient([], new Error("Muitas tentativas."));

    expect(await signInAsDemo(client)).toBe("Muitas tentativas.");
  });

  it("reports a request failure that is not an error object", async () => {
    const { client } = fakeClient([], "offline");

    expect(await signInAsDemo(client)).toBe("offline");
  });

  it("signs in with the given demo address", async () => {
    const { calls, client } = fakeClient([undefined]);

    expect(await signInAsDemo(client, "colaborador.demo@off-board.xyz")).toBeUndefined();
    expect(calls).toEqual([
      "request colaborador.demo@off-board.xyz",
      "verify colaborador.demo@off-board.xyz 246810",
    ]);
  });
});
