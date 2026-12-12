import { seedPlans } from "./billing.fixture.ts";
import { seedEquipment } from "./equipment.fixture.ts";
import { seedExitSurveys } from "./exit-survey.fixture.ts";
import { seedIntegrations } from "./integration.fixture.ts";
import { seedCases } from "./offboarding.fixture.ts";
import { seedTalentPreferences } from "./preferences.fixture.ts";
import { seedResumes, seedTailoredResumes } from "./resume.fixture.ts";
import { baseSeedTeamMembers, type SeedTeamMember } from "./team-member.fixture.ts";

export const demoOrgId = "00000000-0000-4000-8000-00000000de00";
export const demoOrgSlug = "offboard-demo";
export const demoOrgName = "Empresa Demo";
export const demoMemberEmail = "demo@off-board.xyz";
export const demoEmployeeEmail = "colaborador.demo@off-board.xyz";
export const demoProfileCase = "Marina Lopes";
export const demoAnchor = "2026-11-13";

const dayMs = 86_400_000;

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
}

export function demoEmail(email: string) {
  return `${email.split("@")[0]}@demo.off-board.xyz`;
}

export const demoMembers: SeedTeamMember[] = [
  { name: "Conta Demo", email: demoMemberEmail, role: "admin" },
  ...baseSeedTeamMembers.map((member) => ({ ...member, email: demoEmail(member.email) })),
];

export const demoCases = seedCases;

const caseNames = new Set(demoCases.map((item) => item.name));

export const demoEquipment = seedEquipment
  .filter((item) => caseNames.has(item.person))
  .map((item) => ({ ...item, tag: `DEMO-${item.tag}` }));

export const demoExitSurveys = seedExitSurveys.filter((item) => caseNames.has(item.caseName));

const fixtureFor = <Item extends { caseName: string }>(items: readonly Item[]) => {
  const found = items.find((item) => item.caseName === demoProfileCase);

  if (!found) throw new Error(`Demo fixtures need ${demoProfileCase}`);

  return found;
};

export const demoResume = fixtureFor(seedResumes);

export const demoTailoredResumes = seedTailoredResumes.filter(
  (item) => item.caseName === demoProfileCase,
);

export const demoPreferences = fixtureFor(seedTalentPreferences);

export { applicationStages } from "./application.fixture.ts";

export { publicToken } from "./public-page.fixture.ts";

export const demoIntegrations = seedIntegrations.map((item) =>
  item.name === "Transportadora::Correios" ? { ...item, status: "disconnected" as const } : item,
);

export { seedPlans };
