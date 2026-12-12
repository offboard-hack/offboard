import { fileURLToPath } from "node:url";
import { assembleLanding } from "../src/features/landing/site.ts";

const out = process.argv[2];

if (!out) throw new Error("Usage: node landing/assemble.ts <output directory>");

const missing = assembleLanding(fileURLToPath(new URL("..", import.meta.url)), out);

if (missing.length > 0) {
  throw new Error(`The landing references files it does not publish:\n${missing.join("\n")}`);
}
