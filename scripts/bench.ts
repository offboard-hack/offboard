import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { latestCode, readOutbox } from "../apps/api/src/shared/dev-outbox.ts";

const apiPort = 3091;
const webPort = 4193;
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const webOrigin = `http://127.0.0.1:${webPort}`;

const postgresUrl =
  process.env.POSTGRES_URL ??
  process.env.DATABASE_URL ??
  "postgresql://offboard:offboard@127.0.0.1:5439/offboard";

const authSecret = "benchmark-secret-key-at-least-32-characters-long";
const outboxFile = join(tmpdir(), `offboard-bench-outbox-${process.pid}.jsonl`);

const label = process.argv.find((arg) => arg.startsWith("--label="))?.split("=")[1] ?? "run";

const runsArg = Number(
  process.argv.find((arg) => arg.startsWith("--runs="))?.split("=")[1] ?? "15",
);

const warmupRuns = 3;
const measuredRuns = Number.isFinite(runsArg) && runsArg > 0 ? runsArg : 15;

type BenchResult = {
  name: string;
  kind: "api" | "page";
  status: number;
  bytes: number;
  p50: number;
  p95: number;
  mean: number;
  min: number;
  max: number;
  hash: string;
};

function percentile(sorted: number[], p: number) {
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));

  return sorted[index];
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

async function waitForUrl(url: string, timeoutMs = 20_000) {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);

      if (res.status < 500) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
      continue;
    }

    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw new Error(`Timed out waiting for ${url}`);
}

async function signInAdmin() {
  const email = "beatriz.castro@offboard.com";

  const headers = {
    "content-type": "application/json",
    origin: webOrigin,
    "x-offboard-audience": "member",
  };

  const sendRes = await fetch(`${apiOrigin}/api/auth/email-otp/send-verification-otp`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, type: "sign-in" }),
  });

  if (!sendRes.ok) {
    throw new Error(`Failed to send OTP: ${sendRes.status} ${await sendRes.text()}`);
  }

  let code: string | undefined;

  for (let i = 0; i < 20; i++) {
    code = latestCode(readOutbox(outboxFile), email);

    if (code) break;

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  if (!code) throw new Error("OTP code did not appear in outbox");

  const signInRes = await fetch(`${apiOrigin}/api/auth/sign-in/email-otp`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, otp: code }),
  });

  if (!signInRes.ok) {
    throw new Error(`Failed to sign in with OTP: ${signInRes.status} ${await signInRes.text()}`);
  }

  const cookies = signInRes.headers.getSetCookie();
  const cookieHeader = cookies.map((entry) => entry.split(";")[0]).join("; ");

  if (!cookieHeader) throw new Error("No session cookie returned from sign-in");

  return cookieHeader;
}

async function measureUrl(name: string, kind: "api" | "page", url: string, cookie?: string) {
  const headers = new Headers({ "cache-control": "no-store" });

  if (cookie) headers.set("cookie", cookie);

  for (let i = 0; i < warmupRuns; i++) {
    const res = await fetch(url, { headers, redirect: "manual" });
    await res.arrayBuffer();
  }

  const times: number[] = [];
  let lastStatus = 0;
  let lastBytes = 0;
  let lastHash = "";

  for (let i = 0; i < measuredRuns; i++) {
    const start = performance.now();
    const res = await fetch(url, { headers, redirect: "manual" });
    const buf = Buffer.from(await res.arrayBuffer());
    const elapsed = performance.now() - start;

    times.push(elapsed);
    lastStatus = res.status;
    lastBytes = buf.byteLength;

    if (i === 0) {
      lastHash = createHash("sha256").update(buf).digest("hex").slice(0, 12);
    }
  }

  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;

  return {
    name,
    kind,
    status: lastStatus,
    bytes: lastBytes,
    p50: round2(percentile(sorted, 50)),
    p95: round2(percentile(sorted, 95)),
    mean: round2(mean),
    min: round2(sorted[0]),
    max: round2(sorted[sorted.length - 1]),
    hash: lastHash,
  } satisfies BenchResult;
}

function formatTable(title: string, results: BenchResult[]) {
  const sorted = [...results].sort((a, b) => b.p50 - a.p50);
  console.log(`\n=== ${title} (sorted by p50, slowest first) ===`);
  console.log(
    `${"Endpoint / Route".padEnd(36)} ${"Status".padStart(6)} ${"p50 (ms)".padStart(10)} ${"p95 (ms)".padStart(10)} ${"mean (ms)".padStart(10)} ${"Bytes".padStart(10)} ${"Hash".padStart(14)}`,
  );
  console.log("-".repeat(102));

  for (const r of sorted) {
    console.log(
      `${r.name.padEnd(36)} ${String(r.status).padStart(6)} ${r.p50.toFixed(2).padStart(10)} ${r.p95.toFixed(2).padStart(10)} ${r.mean.toFixed(2).padStart(10)} ${String(r.bytes).padStart(10)} ${r.hash.padStart(14)}`,
    );
  }
}

async function main() {
  rmSync(outboxFile, { force: true });

  const children: ChildProcess[] = [];

  const cleanup = () => {
    for (const child of children) {
      if (!child.killed) child.kill("SIGTERM");
    }

    rmSync(outboxFile, { force: true });
  };

  try {
    const apiProc = spawn("npx", ["tsx", "src/server.ts"], {
      cwd: join(process.cwd(), "apps/api"),
      env: {
        ...process.env,
        NODE_ENV: "development",
        API_HOST: "127.0.0.1",
        API_PORT: String(apiPort),
        POSTGRES_URL: postgresUrl,
        DATABASE_URL: postgresUrl,
        WEB_ORIGIN: webOrigin,
        BETTER_AUTH_URL: webOrigin,
        BETTER_AUTH_SECRET: authSecret,
        EMAIL_PROVIDER: "console",
        DEV_EMAIL_OUTBOX: outboxFile,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    children.push(apiProc);

    let apiStderr = "";
    apiProc.stderr?.on("data", (chunk) => {
      apiStderr += String(chunk);
    });

    const webProc = spawn(
      "npx",
      ["vite", "preview", "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"],
      {
        cwd: join(process.cwd(), "apps/web"),
        env: {
          ...process.env,
          API_URL: apiOrigin,
          BETTER_AUTH_URL: webOrigin,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    children.push(webProc);

    let webStderr = "";
    webProc.stderr?.on("data", (chunk) => {
      webStderr += String(chunk);
    });

    try {
      await waitForUrl(`${apiOrigin}/api/health`);
      await waitForUrl(`${webOrigin}/entrar`);
    } catch (err) {
      console.error("API stderr:", apiStderr);
      console.error("Web stderr:", webStderr);
      throw err;
    }

    const cookie = await signInAdmin();

    const casesRes = await fetch(`${apiOrigin}/api/offboardings`, {
      headers: { cookie },
    });

    const casesList: { id: string }[] = await casesRes.json();
    const sampleCaseId = casesList[0]?.id;

    if (!sampleCaseId) throw new Error("No offboarding cases found in database");

    const apiTargets: { name: string; path: string; auth: boolean }[] = [
      { name: "GET /api/health", path: "/api/health", auth: false },
      { name: "GET /api/session", path: "/api/session", auth: true },
      { name: "GET /api/offboardings", path: "/api/offboardings", auth: true },
      {
        name: "GET /api/offboardings/with-tasks",
        path: "/api/offboardings/with-tasks",
        auth: true,
      },
      {
        name: "GET /api/offboardings/:id",
        path: `/api/offboardings/${sampleCaseId}`,
        auth: true,
      },
      { name: "GET /api/equipment", path: "/api/equipment", auth: true },
      { name: "GET /api/equipment-returns", path: "/api/equipment-returns", auth: true },
      { name: "GET /api/checklist-model", path: "/api/checklist-model", auth: true },
      { name: "GET /api/automation-rules", path: "/api/automation-rules", auth: true },
      { name: "GET /api/team", path: "/api/team", auth: true },
      { name: "GET /api/integrations", path: "/api/integrations", auth: true },
      {
        name: "GET /api/exit-surveys/aggregates",
        path: "/api/exit-surveys/aggregates",
        auth: true,
      },
      { name: "GET /api/exit-surveys/comments", path: "/api/exit-surveys/comments", auth: true },
      { name: "GET /api/talent/aggregates", path: "/api/talent/aggregates", auth: true },
      { name: "GET /api/billing/plans", path: "/api/billing/plans", auth: true },
      { name: "GET /api/billing/subscription", path: "/api/billing/subscription", auth: true },
      { name: "GET /api/billing/invoices", path: "/api/billing/invoices", auth: true },
      { name: "GET /api/benefit-policy", path: "/api/benefit-policy", auth: true },
      { name: "GET /api/benefit-assignments", path: "/api/benefit-assignments", auth: true },
    ];

    const pageTargets: { name: string; path: string; auth: boolean }[] = [
      { name: "PAGE /", path: "/", auth: false },
      { name: "PAGE /entrar", path: "/entrar", auth: false },
      { name: "PAGE /busca-candidato", path: "/busca-candidato", auth: false },
      { name: "PAGE /painel", path: "/painel", auth: true },
      { name: "PAGE /desligamentos", path: "/desligamentos", auth: true },
      { name: "PAGE /desligamentos/:caseId", path: `/desligamentos/${sampleCaseId}`, auth: true },
      { name: "PAGE /bens-e-coleta", path: "/bens-e-coleta", auth: true },
      { name: "PAGE /checklist-automatico", path: "/checklist-automatico", auth: true },
      { name: "PAGE /automacoes", path: "/automacoes", auth: true },
      { name: "PAGE /integracoes", path: "/integracoes", auth: true },
      { name: "PAGE /equipe", path: "/equipe", auth: true },
      { name: "PAGE /resultados-e-feedback", path: "/resultados-e-feedback", auth: true },
      { name: "PAGE /planos-e-gastos", path: "/planos-e-gastos", auth: true },
    ];

    const apiResults: BenchResult[] = [];

    for (const target of apiTargets) {
      apiResults.push(
        await measureUrl(
          target.name,
          "api",
          `${apiOrigin}${target.path}`,
          target.auth ? cookie : undefined,
        ),
      );
    }

    const pageResults: BenchResult[] = [];

    for (const target of pageTargets) {
      pageResults.push(
        await measureUrl(
          target.name,
          "page",
          `${webOrigin}${target.path}`,
          target.auth ? cookie : undefined,
        ),
      );
    }

    formatTable(`API ENDPOINTS [${label}]`, apiResults);
    formatTable(`WEB PAGES SSR [${label}]`, pageResults);

    const outPath = join(tmpdir(), `offboard-bench-${label}.json`);
    writeFileSync(
      outPath,
      JSON.stringify({ label, measuredRuns, apiResults, pageResults }, null, 2),
    );
    console.log(`\nSaved benchmark report to ${outPath}`);
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
