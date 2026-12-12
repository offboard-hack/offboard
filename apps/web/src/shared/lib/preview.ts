import { createIsomorphicFn } from "@tanstack/react-start";
import { z } from "zod";
import { inPreview } from "./preview-path";
import { requestPath } from "./preview.server";

const refusalBody = z.object({ code: z.literal("demo") });
const refusalShownMs = 6000;
const refusalListeners = new Set<() => void>();
let refusalShown = false;
let refusalTimer: number | undefined;

const currentPath = createIsomorphicFn()
  .server(requestPath)
  .client(() => window.location.pathname);

export function isPreview() {
  return inPreview(currentPath());
}

function showRefusal(shown: boolean) {
  refusalShown = shown;

  for (const listener of refusalListeners) listener();
}

export async function reportPreviewRefusal(response: Response) {
  if (response.status !== 403) return;

  const body: unknown = await response.json().catch(() => undefined);

  if (!refusalBody.safeParse(body).success) return;

  window.clearTimeout(refusalTimer);
  refusalTimer = window.setTimeout(() => showRefusal(false), refusalShownMs);
  showRefusal(true);
}

export const previewRefusal = {
  subscribe(listener: () => void) {
    refusalListeners.add(listener);

    return () => {
      refusalListeners.delete(listener);
    };
  },
  shown: () => refusalShown,
};
