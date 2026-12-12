import { createPortalAbility, demoOrgId, type PortalPermission } from "@offboard/access";
import { Elysia } from "elysia";
import type { PortalAuth } from "./portal-auth.js";
import { previewOf, previewRefusal } from "./preview.js";

export function portalAccess(auth: PortalAuth, webOrigin: string) {
  return new Elysia({ name: "offboard:portal-access" }).macro({
    permit: (permission: PortalPermission) => ({
      async resolve({ request, set, status }) {
        set.headers["cache-control"] = "no-store";
        const preview = previewOf(request);

        if (preview) {
          const principal = preview === "read" ? await auth.preview?.member() : undefined;

          return principal ? { principal } : status(403, previewRefusal);
        }

        const access = await auth.resolvePrincipal(request.headers);

        if (access.kind === "anonymous") return status(401, { error: "Unauthorized" });

        if (access.kind !== "authenticated") return status(403, { error: "Forbidden" });

        const isRead = request.method === "GET" || request.method === "HEAD";

        if (access.principal.orgId === demoOrgId && !isRead) return status(403, previewRefusal);

        const allowed = createPortalAbility(access.principal.role).can(...permission);

        if (!allowed || (!isRead && request.headers.get("origin") !== webOrigin)) {
          return status(403, { error: "Forbidden" });
        }

        return { principal: access.principal };
      },
    }),
  });
}

export type PortalAccessPlugin = ReturnType<typeof portalAccess>;
