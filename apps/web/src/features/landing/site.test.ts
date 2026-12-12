import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import { securityHeaders } from "@/shared/lib/security-headers.server";
import {
  assembleLanding,
  landingDirectories,
  landingFiles,
  landingHostFiles,
  landingOrigin,
  landingPages,
  localReferences,
  servedFile,
} from "./site";

const webRoot = resolve(import.meta.dirname, "../../..");
const made: string[] = [];

function temporary() {
  const directory = mkdtempSync(join(tmpdir(), "offboard-landing-"));

  made.push(directory);

  return directory;
}

afterEach(() => {
  for (const directory of made.splice(0)) rmSync(directory, { recursive: true, force: true });
});

test("finds every address a page asks its own host for", () => {
  const html = `
    <link rel="canonical" href="${landingOrigin}/" />
    <link rel="preload" href="/fonts/a.woff2" imagesrcset="/img/a-240w.webp 240w, /img/a.webp 320w" />
    <meta property="og:image" content="${landingOrigin}/og.png" />
    <style>@font-face { src: url("/fonts/a.woff2") format("woff2"); } .x { background: url(/img/bg.svg); }</style>
    <img src="/img/a.webp?v=2" srcset="/img/a-240w.webp 240w, /img/a.webp 320w" />
    <a href="/about#equipe">Sobre</a>
    <a href="https://app.off-board.xyz/entrar">Portal</a>
    <a href="#conteudo">Pular</a>
    <script type="application/ld+json">{"url": "${landingOrigin}", "logo": "${landingOrigin}/icon.svg"}</script>
  `;

  expect(localReferences(html)).toEqual([
    "/",
    "/about",
    "/fonts/a.woff2",
    "/icon.svg",
    "/img/a-240w.webp",
    "/img/a.webp",
    "/img/bg.svg",
    "/og.png",
  ]);
});

test("maps an address to the file the static host serves for it", () => {
  expect(servedFile("/")).toBe("index.html");
  expect(servedFile("/about")).toBe("about.html");
  expect(servedFile("/about/")).toBe("about.html");
  expect(servedFile("/landing/hero-cv.webp")).toBe("landing/hero-cv.webp");
});

test("publishes every file the landing pages reference", () => {
  const out = temporary();

  expect(assembleLanding(webRoot, out)).toEqual([]);

  const published = [
    ...Object.keys(landingPages),
    ...landingFiles,
    ...landingDirectories,
    ...landingHostFiles,
  ];

  for (const name of published) expect(existsSync(join(out, name)), name).toBe(true);

  expect(readFileSync(join(out, "_redirects"), "utf8")).toBe("/sobre /about 308\n");

  expect(readFileSync(join(out, "about.html"), "utf8")).toContain("Sobre a Offboard");
  expect(readFileSync(join(out, "robots.txt"), "utf8")).toContain(`${landingOrigin}/sitemap.xml`);

  const headers = readFileSync(join(out, "_headers"), "utf8");

  for (const [name, value] of securityHeaders) {
    expect(headers).toContain(`  ${name}: ${value}\n`);
  }

  for (const page of ["/", "/about"]) {
    expect(readFileSync(join(out, "sitemap.xml"), "utf8")).toContain(
      `<loc>${landingOrigin}${page}</loc>`,
    );
  }
});

test("names the page and the address when a referenced file is not published", () => {
  const root = temporary();

  for (const [name, source] of Object.entries(landingPages)) {
    const body =
      name === "index.html" ? '<img src="/landing/missing.webp" /><a href="/about">' : "";

    mkdirSync(dirname(join(root, source)), { recursive: true });
    writeFileSync(join(root, source), body);
  }

  for (const name of landingFiles) {
    mkdirSync(join(root, "public"), { recursive: true });
    writeFileSync(join(root, "public", name), "");
  }

  for (const name of landingDirectories) {
    mkdirSync(join(root, "public", name), { recursive: true });
    writeFileSync(join(root, "public", name, "present.txt"), "");
  }

  for (const name of landingHostFiles) {
    mkdirSync(join(root, "landing"), { recursive: true });
    writeFileSync(join(root, "landing", name), "");
  }

  expect(assembleLanding(root, temporary())).toEqual(["index.html: /landing/missing.webp"]);
});
