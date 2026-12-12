import { previewHeader } from "@offboard/access";
import { createApiClient } from "@offboard/api-client";
import { getRequest, getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { apiTransport } from "./api-transport.server";
import { isPreview } from "./preview";

export function createServerApiClient() {
  const deploymentHost = process.env.VERCEL_URL;
  const deploymentOrigin = deploymentHost ? `https://${deploymentHost}` : undefined;

  const fetcher = apiTransport.getStore();

  const origin = fetcher
    ? new URL(getRequest().url).origin
    : (process.env.API_URL ??
      (deploymentOrigin && (process.env.BETTER_AUTH_URL ?? deploymentOrigin)) ??
      "http://localhost:3001");

  const headers = new Headers();
  const preview = isPreview();
  const cookie = preview ? undefined : getRequestHeader("cookie");
  const requestOrigin = getRequestHeader("origin");
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

  if (preview) headers.set(previewHeader, "1");

  if (cookie) headers.set("cookie", cookie);

  if (requestOrigin) headers.set("origin", requestOrigin);

  if (!fetcher && bypass && new URL(origin).origin === deploymentOrigin) {
    headers.set("x-vercel-protection-bypass", bypass);
  }

  setResponseHeader("Cache-Control", "private, no-store");

  return createApiClient(origin, {
    fetcher,
    headers,
    parseDate: false,
    fetch: { cache: "no-store", redirect: "error" },
  });
}
