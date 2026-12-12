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

  expect(items).toHaveLength(6);
  expect(items.every((attributes) => attributes.includes('name="duvidas"'))).toBe(true);
  expect(items.filter((attributes) => /\bopen\b/.test(attributes))).toEqual([items[0]]);
});

const schemas = [
  ...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g),
].map(([, json]) => JSON.parse(json));

test("the summary credits the organization and shows the article dates", () => {
  const organization = schemas.find((entry) => entry["@type"] === "Organization");
  const article = schemas.find((entry) => entry["@type"] === "Article");
  const summary = html.split('<section class="summary"')[1].split("</section>")[0];

  expect(organization.sameAs).toContain("https://github.com/offboard-hack");
  expect(article.author["@id"]).toBe(organization["@id"]);
  expect(summary).toContain(`rel="author">${organization.name}</a>`);

  for (const date of [article.datePublished, article.dateModified]) {
    expect(summary).toContain(`<time datetime="${date.slice(0, 10)}">`);
  }
});

test("the first heading after the title introduces the summary before the dashboard", () => {
  const intro = html.split("</h1>")[1].split('class="preview"')[0];

  expect(intro.trim()).toMatch(/^<h2>TL;DR<\/h2>\s*<p>\s*A Offboard/);
});

test("the published FAQ matches the questions and answers that visitors read", () => {
  const faq = schemas.find((entry) => entry["@type"] === "FAQPage");
  const answers = [...html.matchAll(/<summary>(.*?)<\/summary>\s*<p>(.*?)<\/p>/gs)];
  expect(answers[0][2].replace(/\s+/g, " ")).toMatch(
    /estimativas para o piloto.*Prata.*R\$ 300.*Ouro.*R\$ 800.*Platina.*R\$ 1\.500/,
  );

  expect(faq.mainEntity).toEqual(
    answers.map(([, question, answer]) => ({
      "@type": "Question",
      name: question.trim(),
      acceptedAnswer: { "@type": "Answer", text: answer.replace(/\s+/g, " ").trim() },
    })),
  );
});
