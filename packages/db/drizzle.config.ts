import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

const repositoryEnvFile = resolve(process.cwd(), "../../.env");

if (existsSync(repositoryEnvFile)) process.loadEnvFile(repositoryEnvFile);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/*.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "" },
});
