import type { MongoAbility } from "@casl/ability";
import { AbilityBuilder, createMongoAbility } from "@casl/ability";
import { z } from "zod";

export const memberRoleSchema = z.enum(["admin", "rh", "gestor", "visualizador"]);

export type MemberRole = z.infer<typeof memberRoleSchema>;

export const principalSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  role: memberRoleSchema,
  orgId: z.string().uuid(),
  orgName: z.string(),
});

export type PortalPrincipal = z.infer<typeof principalSchema>;

export type PortalPermission = [
  "manage" | "read" | "create" | "update",
  (
    | "all"
    | "Offboarding"
    | "Invite"
    | "Team"
    | "Integrations"
    | "ExitSurveys"
    | "Billing"
    | "TalentAggregates"
  ),
];

export function createPortalAbility(role: MemberRole) {
  const { can, build } = new AbilityBuilder<MongoAbility<PortalPermission>>(createMongoAbility);

  can("read", ["Offboarding", "Billing"]);

  if (role === "admin") {
    can("manage", "all");
  }

  if (role === "rh") {
    can(["create", "update"], "Offboarding");
    can("create", "Invite");
    can("read", ["ExitSurveys", "TalentAggregates"]);
  }

  return build();
}

export const demoOrgId = "00000000-0000-4000-8000-00000000de00";
export const demoMemberEmail = "demo@off-board.xyz";
export const demoEmployeeEmail = "colaborador.demo@off-board.xyz";
export const demoSignInCode = "246810";

export function createDemoAbility() {
  const { can, build } = new AbilityBuilder<MongoAbility<PortalPermission>>(createMongoAbility);

  can("read", "all");
  can(["create", "update"], "Offboarding");

  return build();
}
