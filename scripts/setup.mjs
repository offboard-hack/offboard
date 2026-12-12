import { execSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const placeholder = "change-me-generate-with-openssl-rand-hex-32";

function step(message) {
  console.log(`\n▸ ${message}`);
}

function run(command) {
  execSync(command, { cwd: root, stdio: "inherit" });
}

function readEnv() {
  const values = {};

  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);

    if (match) values[match[1]] = match[2];
  }

  return values;
}

step("Configuration (.env)");

if (existsSync(envPath)) {
  console.log("  .env already exists, keeping it.");
} else {
  const resumes = join(root, ".data", "resumes");
  mkdirSync(resumes, { recursive: true });

  const env = readFileSync(join(root, ".env.example"), "utf8")
    .replace(placeholder, randomBytes(32).toString("hex"))
    .replace(/^# RESUME_STORAGE_DIR=.*$/m, `RESUME_STORAGE_DIR=${resumes}`);

  writeFileSync(envPath, env, { mode: 0o600 });
  console.log("  Created .env with a random BETTER_AUTH_SECRET and local résumé storage.");
}

const env = { ...readEnv(), ...process.env };
const databaseUrl = env.DATABASE_URL || env.POSTGRES_URL;
const usesBundledDatabase = /@(localhost|127\.0\.0\.1):5432\/offboard$/.test(databaseUrl ?? "");

step("PostgreSQL 16 + pgvector");

if (!usesBundledDatabase) {
  console.log("  POSTGRES_URL points at your own database, skipping Docker.");
} else if (spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0) {
  run("docker compose up -d --wait postgres");
} else {
  console.error(
    "  Docker is not running. Start Docker and run `npm run setup` again,\n" +
      "  or point POSTGRES_URL in .env at a PostgreSQL 16 database with the vector extension.",
  );
  process.exit(1);
}

step("Migrations");

run("npm run migrate -w @offboard/db");

step("Sample data");

run("npm run seed -w @offboard/db");

console.log(`
✓ Ready. Start the app with:

    npm run dev

  Portal:           http://localhost:5173
  Read-only demo:   http://localhost:5173/demo
  Sign in at /entrar as beatriz.castro@offboard.com and copy the code from the API log.
`);
