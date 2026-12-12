import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

test("each benefit opens its own employee demo screen and has a local illustration", () => {
  const screens = [
    ["cv", "curriculo"],
    ["vagas", "carreira"],
    ["job", "carreira&amp;carreira=candidaturas"],
    ["agenda", "hoje"],
  ];

  for (const [id, screen] of screens) {
    const panel = html.split(`id="tela-${id}"`)[1]?.split("</section>")[0];

    expect(html).toContain(`aria-controls="tela-${id}"`);
    expect(panel).toContain(`href="https://app.off-board.xyz/demo/colaborador?tela=${screen}"`);
    expect(panel).toContain('src="/landing/');
  }
});

test("the responsive previews reference WebP files in the public directory", () => {
  const images = new Set(html.match(/\/landing\/[\w-]+\.webp/g));

  expect(images.size).toBeGreaterThan(0);

  for (const image of images) {
    const bytes = readFileSync(new URL(`../../../../public${image}`, import.meta.url));

    expect(bytes.toString("ascii", 8, 12), image).toBe("WEBP");
  }
});

test("the FAQ is one native accordion with the first answer expanded", () => {
  const items = [...html.matchAll(/<details\b([^>]*)>/g)].map((match) => match[1]);

  expect(items).toHaveLength(5);
  expect(items.every((attributes) => attributes.includes('name="duvidas"'))).toBe(true);
  expect(items.filter((attributes) => /\bopen\b/.test(attributes))).toEqual([items[0]]);
});

test("the published FAQ matches the questions and answers that visitors read", () => {
  const schema = html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/);
  const graph = JSON.parse(schema?.[1] ?? "{}")["@graph"];
  const faq = graph.find((entry: { "@type": string }) => entry["@type"] === "FAQPage");
  const answers = [...html.matchAll(/<summary>(.*?)<\/summary>\s*<p>(.*?)<\/p>/gs)];

  expect(faq.mainEntity).toEqual(
    answers.map(([, question, answer]) => ({
      "@type": "Question",
      name: question.trim(),
      acceptedAnswer: { "@type": "Answer", text: answer.replace(/\s+/g, " ").trim() },
    })),
  );
});
