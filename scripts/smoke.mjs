const base = new URL(process.argv[2] ?? "http://localhost:3000");
const attempts = Number(process.env.SMOKE_ATTEMPTS ?? 5);
const preview = { "x-offboard-preview": "1" };

const checks = [
  {
    name: "API health",
    path: "/api/health",
    expect: async (response) => (await response.json()).status === "ok",
  },
  {
    name: "Demo cases through the API",
    path: "/api/offboardings",
    headers: preview,
    expect: async (response) => Array.isArray(await response.json()),
  },
  {
    name: "Sign-in page",
    path: "/entrar",
    expect: async (response) => (await response.text()).includes("<title>"),
  },
  {
    name: "Demo HR portal (SSR + database)",
    path: "/demo/desligamentos",
    expect: async (response) => (await response.text()).includes("Desligamentos"),
  },
  {
    name: "Demo collaborator portal",
    path: "/demo/colaborador",
    expect: async (response) => (await response.text()).includes("<title>"),
  },
  {
    name: "Security headers",
    path: "/entrar",
    expect: async (response) =>
      response.headers.get("x-frame-options") === "DENY" &&
      (response.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"),
  },
];

async function attempt(check) {
  const response = await fetch(new URL(check.path, base), {
    headers: check.headers,
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) return `status ${response.status}`;

  return (await check.expect(response)) ? undefined : "unexpected response";
}

async function run(check) {
  let failure = "not run";

  for (let round = 1; round <= attempts; round += 1) {
    failure = await attempt(check).catch((error) => String(error));

    if (!failure) return true;

    await new Promise((resolve) => setTimeout(resolve, round * 1000));
  }

  console.error(`✗ ${check.name} (${check.path}): ${failure}`);

  return false;
}

let passed = true;

for (const check of checks) {
  if (await run(check)) console.log(`✓ ${check.name}`);
  else passed = false;
}

if (!passed) {
  console.error(`\nSmoke test failed against ${base.origin}`);
  process.exit(1);
}

console.log(`\nSmoke test passed against ${base.origin}`);
