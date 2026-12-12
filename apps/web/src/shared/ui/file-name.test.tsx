import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FileName, splitFileName } from "./file-name";

describe("splitFileName", () => {
  it("keeps the extension and trailing stem characters together for long names", () => {
    const parts = splitFileName("Q4-board-deck-final-v5-legal.pdf");

    expect(parts).toEqual({
      start: "Q4-board-deck-final-v",
      end: "5-legal.pdf",
    });
    expect(parts.start + parts.end).toBe("Q4-board-deck-final-v5-legal.pdf");
  });

  it("keeps at least three leading characters when the stem is medium length", () => {
    const parts = splitFileName("curriculo.pdf");

    expect(parts).toEqual({
      start: "cur",
      end: "riculo.pdf",
    });
    expect(parts.start + parts.end).toBe("curriculo.pdf");
  });

  it("does not split short file names with extensions", () => {
    expect(splitFileName("data.csv")).toEqual({ start: "data.csv", end: "" });
    expect(splitFileName("cv.pdf")).toEqual({ start: "cv.pdf", end: "" });
  });

  it("splits long file names without an extension", () => {
    const parts = splitFileName("desligamentos-2026-final");

    expect(parts).toEqual({
      start: "desligamentos-2026",
      end: "-final",
    });
    expect(parts.start + parts.end).toBe("desligamentos-2026-final");
  });

  it("does not split short file names without an extension or dotfiles", () => {
    expect(splitFileName("Makefile")).toEqual({ start: "Makefile", end: "" });
    expect(splitFileName(".env")).toEqual({ start: ".env", end: "" });
    expect(splitFileName("")).toEqual({ start: "", end: "" });
  });

  it("treats trailing dots or overly long extensions as extensionless names", () => {
    expect(splitFileName("arquivo-muito-longo.")).toEqual({
      start: "arquivo-muito-",
      end: "longo.",
    });
    expect(splitFileName("relatorio.extensao-longa-demais")).toEqual({
      start: "relatorio.extensao-longa-",
      end: "demais",
    });
  });

  it("preserves surrogate pairs and accented characters without splitting code points", () => {
    const name = "currículo-🚀-versão-final.pdf";
    const parts = splitFileName(name);

    expect(parts.start + parts.end).toBe(name);
    expect(parts.end).toBe("o-final.pdf");
  });
});

describe("FileName", () => {
  it("renders a two-part middle-truncation structure with the full title attribute", () => {
    const html = renderToStaticMarkup(
      <FileName name="desligamentos-q4-2026-final.csv" className="font-medium" />,
    );

    expect(html).toContain('title="desligamentos-q4-2026-final.csv"');
    expect(html).toContain('<span class="sr-only">desligamentos-q4-2026-final.csv</span>');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("font-medium");
    expect(html).toContain("text-ellipsis");
    expect(html).toContain("shrink-0");
    expect(html).toContain(">desligamentos-q4-202<");
    expect(html).toContain(">6-final.csv<");
  });

  it("renders a single truncated span for short file names", () => {
    const html = renderToStaticMarkup(<FileName name="cv.pdf" />);

    expect(html).toContain('title="cv.pdf"');
    expect(html).toContain("truncate");
    expect(html).not.toContain("shrink-0");
  });
});
