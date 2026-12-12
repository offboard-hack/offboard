import { demoMemberEmail } from "@offboard/access";
import { Elysia, t } from "elysia";
import { errorResponse } from "../../shared/http.js";
import type { SearchQuota } from "../../shared/search-quota.js";
import type { OrganizationsRepository } from "./repository.js";

const limits = { visitor: 100, total: 500 };

const reservedSlugs = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "billing",
  "help",
  "login",
  "offboard-demo",
  "signup",
  "status",
  "support",
  "www",
]);

const signupError = t.Object({ error: t.String(), code: t.String() });

export function organizationsRoutes(repos: OrganizationsRepository, quota: SearchQuota) {
  return new Elysia().post(
    "/signup",
    async ({ body, request, set, status }) => {
      if (!(await quota.takeForVisitor("signup", request, limits))) {
        return status(429, { error: "Too many signups" });
      }

      if (reservedSlugs.has(body.slug))
        return status(409, { error: "Slug already in use", code: "slug-taken" });

      if (body.adminEmail.trim().toLowerCase() === demoMemberEmail)
        return status(409, { error: "Email already in use", code: "email-in-use" });

      const result = await repos.createOrgWithAdmin(
        body.orgName,
        body.slug,
        body.adminName,
        body.adminEmail,
      );

      if (result === "slug-taken")
        return status(409, { error: "Slug already in use", code: "slug-taken" });

      if (result === "email-in-use")
        return status(409, { error: "Email already in use", code: "email-in-use" });

      set.status = 201;

      return { orgId: result.orgId, slug: body.slug };
    },
    {
      body: t.Object({
        orgName: t.String({ minLength: 1, maxLength: 255 }),
        slug: t.String({ minLength: 1, maxLength: 100, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
        adminName: t.String({ minLength: 1, maxLength: 255 }),
        adminEmail: t.String({ format: "email", maxLength: 255 }),
      }),
      response: {
        201: t.Object({ orgId: t.String(), slug: t.String() }),
        409: signupError,
        429: errorResponse,
      },
    },
  );
}
