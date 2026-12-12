import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const landingOrigin = "https://off-board.xyz";

export const landingPages = {
  "index.html": "src/features/landing/recolocacao/index.html",
  "about.html": "src/features/landing/sobre/index.html",
  "404.html": "src/features/landing/nao-encontrada/index.html",
};

export const landingFiles = ["llms.txt", "llms-full.txt", "og-image.png", "offboard-icon.svg"];

export const landingDirectories = ["landing", "fonts"];

export const landingHostFiles = ["_headers", "_redirects", "robots.txt", "sitemap.xml"];

const attribute = /(?:href|src)="(\/[^"]*)"/g;
const candidates = /(?:srcset|imagesrcset)="([^"]*)"/g;
const stylesheet = /url\(["']?(\/[^)"']+)/g;
const absolute = /https:\/\/off-board\.xyz(\/[\w./~-]*)?/g;

function captures(html: string, pattern: RegExp) {
  return [...html.matchAll(pattern)].map((match) => match[1] ?? "/");
}

export function localReferences(html: string) {
  const sets = captures(html, candidates).flatMap((set) =>
    set.split(",").map((candidate) => candidate.trim().split(/\s+/)[0]),
  );

  const found = [
    ...captures(html, attribute),
    ...sets,
    ...captures(html, stylesheet),
    ...captures(html, absolute),
  ];

  return [...new Set(found.map((reference) => reference.replace(/[?#].*$/, "")))].sort();
}

export function servedFile(reference: string) {
  const path = reference.replace(/^\/+/, "").replace(/\/+$/, "");

  if (path === "") return "index.html";

  return /\.[a-z0-9]+$/i.test(path) ? path : `${path}.html`;
}

export function assembleLanding(webRoot: string, out: string) {
  for (const [name, source] of Object.entries(landingPages)) {
    mkdirSync(dirname(join(out, name)), { recursive: true });
    cpSync(join(webRoot, source), join(out, name));
  }

  for (const name of [...landingFiles, ...landingDirectories]) {
    cpSync(join(webRoot, "public", name), join(out, name), { recursive: true });
  }

  for (const name of landingHostFiles) cpSync(join(webRoot, "landing", name), join(out, name));

  return Object.keys(landingPages).flatMap((name) =>
    localReferences(readFileSync(join(out, name), "utf8")).flatMap((reference) =>
      existsSync(join(out, servedFile(reference))) ? [] : [`${name}: ${reference}`],
    ),
  );
}
