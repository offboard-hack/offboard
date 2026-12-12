import { describe, expect, it } from "vitest";
import { inPreview, outsidePreview, previewRewrite } from "./preview-path";

const origin = "https://app.off-board.xyz";

describe("preview path", () => {
  it("recognizes only paths under the preview prefix", () => {
    expect(inPreview("/demo")).toBe(true);
    expect(inPreview("/demo/desligamentos")).toBe(true);
    expect(inPreview("/demonstracao")).toBe(false);
    expect(inPreview("/desligamentos")).toBe(false);
    expect(inPreview("/")).toBe(false);
  });

  it("strips the prefix on the way in and keeps the query", () => {
    const { input } = previewRewrite({ active: () => true, home: "/desligamentos" });

    expect(input({ url: new URL(`${origin}/demo/colaborador?tela=saida`) })?.href).toBe(
      `${origin}/colaborador?tela=saida`,
    );
    expect(input({ url: new URL(`${origin}/demo`) })?.pathname).toBe("/desligamentos");
    expect(input({ url: new URL(`${origin}/desligamentos`) })).toBeUndefined();
  });

  it("adds the prefix on the way out only while the preview is open", () => {
    const open = previewRewrite({ active: () => true, home: "/desligamentos" });
    const closed = previewRewrite({ active: () => false, home: "/desligamentos" });

    expect(open.output({ url: new URL(`${origin}/equipe?page=2`) })?.href).toBe(
      `${origin}/demo/equipe?page=2`,
    );
    expect(closed.output({ url: new URL(`${origin}/equipe`) })).toBeUndefined();
  });

  it("leaves the preview only for a path on the same origin", () => {
    expect(outsidePreview("/entrar?voltar=%2Fequipe")).toBe("/entrar?voltar=%2Fequipe");
    expect(outsidePreview("//evil.example/entrar")).toBe("/");
    expect(outsidePreview("/\\evil.example")).toBe("/");
    expect(outsidePreview("https://evil.example")).toBe("/");
  });
});
