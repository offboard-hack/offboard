import { fileURLToPath, pathToFileURL } from "node:url";
import { serve } from "srvx";
import { staticMiddleware } from "srvx/static";
import { withSecurityHeaders } from "./src/shared/lib/security-headers.server.ts";

type FetchHandler = { fetch(request: Request): Response | Promise<Response> };

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const apiUrl = new URL(process.env.API_URL ?? "http://localhost:3001");

// WARNING: dist/server/server.js is the TanStack Start build, whose default export is a fetch handler.
const { default: start } = (await import(pathToFileURL(`${dist}server/server.js`).href)) as {
  default: FetchHandler;
};

const visitorAddressHeaders = [
  "host",
  "connection",
  "cf-connecting-ip",
  "x-forwarded-for",
  "x-real-ip",
];

async function proxyApi(request: Request) {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, apiUrl);
  const headers = new Headers(request.headers);

  for (const name of visitorAddressHeaders) headers.delete(name);

  headers.set("accept-encoding", "identity");

  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
    redirect: "manual",
    signal: request.signal,
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  const response = await fetch(target, init);

  const out = new Headers(response.headers);
  out.delete("content-encoding");
  out.delete("content-length");

  return new Response(response.body, { status: response.status, headers: out });
}

serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: process.env.HOST ?? "127.0.0.1",
  middleware: [
    async (request, next) => withSecurityHeaders(await next()),
    (request, next) =>
      new URL(request.url).pathname.startsWith("/api/") ? proxyApi(request) : next(),
    staticMiddleware({ dir: `${dist}client` }),
  ],
  fetch: (request) => start.fetch(request),
});
