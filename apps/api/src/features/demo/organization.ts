import type { Database } from "@offboard/db/client";
import { seedAutomationRules } from "@offboard/db/automation-rules";
import {
  applicationStages,
  demoAnchor,
  demoCases,
  demoEmail,
  demoEmployeeEmail,
  demoEquipment,
  demoExitSurveys,
  demoMembers,
  demoOrgId,
  demoOrgName,
  demoOrgSlug,
  demoPreferences,
  demoProfileCase,
  demoResume,
  demoTailoredResumes,
  publicToken,
  demoIntegrations,
  shiftDate,
} from "@offboard/db/demo-fixture";
import {
  applicationEvents,
  applications,
  automationRules,
  benefitAssignments,
  benefitInvoices,
  benefitPolicies,
  checklistModels,
  employeeAccess,
  employeeStates,
  equipment,
  exitSurveys,
  integrations,
  invoices,
  jobs,
  offboardingCases,
  organizations,
  plans,
  publicPages,
  resumeSuggestions,
  resumes,
  subscriptions,
  subtasks,
  talentPreferences,
  talentProfiles,
  tasks,
  teamMembers,
} from "@offboard/db/schema";
import { emptyEmployeePlan } from "@offboard/employee";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { addMonths, saoPauloDate } from "../../shared/sao-paulo-date.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type Executor = Database | Transaction;

const dayMs = 86_400_000;
const hourMs = 3_600_000;
const sponsoredDays = 120;
const demoApplications = 3;
const demoPlanSlug = "platinum-premium";
export const demoPublicSlug = "marina-lopes";

const orgScoped = [
  talentProfiles,
  benefitInvoices,
  invoices,
  subscriptions,
  benefitAssignments,
  benefitPolicies,
  employeeStates,
  employeeAccess,
  exitSurveys,
  equipment,
  subtasks,
  tasks,
  offboardingCases,
  integrations,
  teamMembers,
  automationRules,
  checklistModels,
] as const;

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);
}

async function clearOrganization(db: Executor) {
  for (const table of orgScoped) {
    await db.delete(table).where(eq(table.orgId, demoOrgId));
  }
}

async function insertCases(tx: Transaction, offset: number) {
  const caseIds: Record<string, string> = {};

  for (const { tasks: caseTasks, ...item } of demoCases) {
    const [created] = await tx
      .insert(offboardingCases)
      .values({ ...item, orgId: demoOrgId, deadline: shiftDate(item.deadline, offset) })
      .returning({ id: offboardingCases.id });

    caseIds[item.name] = created.id;

    for (const [position, task] of caseTasks.entries()) {
      const [inserted] = await tx
        .insert(tasks)
        .values({
          orgId: demoOrgId,
          caseId: created.id,
          team: task.team,
          title: task.title,
          status: task.status,
          phase: task.phase ?? null,
          description: task.description ?? null,
          dueDate: task.dueDate ? shiftDate(task.dueDate, offset) : null,
          dueTime: task.dueTime ?? null,
          trackingCode: task.trackingCode ?? null,
          position,
        })
        .returning({ id: tasks.id });

      if (task.subtasks?.length) {
        await tx.insert(subtasks).values(
          task.subtasks.map((sub, index) => ({
            orgId: demoOrgId,
            taskId: inserted.id,
            title: sub.title,
            done: sub.done,
            position: index,
          })),
        );
      }
    }
  }

  return caseIds;
}

async function insertEquipmentAndSurveys(
  tx: Transaction,
  caseIds: Record<string, string>,
  offset: number,
) {
  await tx.insert(equipment).values(
    demoEquipment.map(({ person, scheduledDate, ...item }) => ({
      ...item,
      orgId: demoOrgId,
      caseId: caseIds[person],
      scheduledDate: scheduledDate ? shiftDate(scheduledDate, offset) : null,
    })),
  );

  await tx.insert(exitSurveys).values(
    demoExitSurveys.map(({ caseName, submittedAt, ...survey }) => ({
      ...survey,
      orgId: demoOrgId,
      caseId: caseIds[caseName],
      submittedAt: new Date(submittedAt.getTime() + offset * dayMs),
    })),
  );
}

async function insertProfile(tx: Transaction, caseId: string, today: string) {
  const sponsoredUntil = shiftDate(today, sponsoredDays);

  await tx.insert(employeeAccess).values({
    caseId,
    orgId: demoOrgId,
    email: demoEmployeeEmail,
    personalEmail: null,
    plan: emptyEmployeePlan,
    careerSponsoredUntil: sponsoredUntil,
  });

  const [profile] = await tx
    .insert(talentProfiles)
    .values({
      orgId: demoOrgId,
      caseId,
      personalEmail: demoEmail("marina.lopes@exemplo.com"),
      name: demoProfileCase,
      sponsoredUntil,
      termsAcceptedAt: new Date(),
      firstSignedInAt: new Date(),
    })
    .returning({ id: talentProfiles.id });

  const scoredAt = new Date(Date.now() - demoResume.scoredDaysAgo * dayMs);

  const [resume] = await tx
    .insert(resumes)
    .values({
      profileId: profile.id,
      kind: "base",
      content: demoResume.content,
      score: Object.values(demoResume.scoreBreakdown).reduce((sum, entry) => sum + entry.points, 0),
      scoreBreakdown: demoResume.scoreBreakdown,
      scoredAt,
      updatedAt: scoredAt,
    })
    .returning({ id: resumes.id });

  const texts: Record<string, string> = Object.fromEntries(
    [
      demoResume.content.headline,
      demoResume.content.summary,
      ...demoResume.content.experiences.flatMap((experience) => experience.bullets),
    ].map((node) => [node.id, node.text]),
  );

  await tx.insert(resumeSuggestions).values(
    demoResume.suggestions.map((suggestion) => ({
      resumeId: resume.id,
      originalText: texts[suggestion.targetNodeId],
      ...suggestion,
    })),
  );

  const { caseName: _caseName, ...preferences } = demoPreferences;

  await tx.insert(talentPreferences).values({ profileId: profile.id, ...preferences });

  await tx
    .insert(publicPages)
    .values({ profileId: profile.id, slug: demoPublicSlug, enabled: true })
    .onConflictDoNothing({ target: publicPages.slug });

  const openJobs = await tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(isNull(jobs.closedAt))
    .orderBy(desc(jobs.postedAt))
    .limit(demoApplications + demoTailoredResumes.length);

  for (const [index, job] of openJobs.slice(demoApplications).entries()) {
    const tailored = demoTailoredResumes[index];

    await tx.insert(resumes).values({
      profileId: profile.id,
      kind: "tailored",
      status: tailored.status,
      jobId: job.id,
      content: tailored.content,
      matchScore: tailored.matchScore,
      createdAt: scoredAt,
      updatedAt: new Date(Date.now() - tailored.updatedHoursAgo * hourMs),
    });
  }

  for (const [index, job] of openJobs.slice(0, demoApplications).entries()) {
    const stages = applicationStages.slice(0, index + 1);
    const appliedAt = new Date(Date.now() - (index + 1) * 3 * dayMs);
    const at = (stage: number) => new Date(appliedAt.getTime() + stage * dayMs);

    const [created] = await tx
      .insert(applications)
      .values({
        profileId: profile.id,
        jobId: job.id,
        resumeId: resume.id,
        publicToken: publicToken(),
        status: stages[stages.length - 1],
        furthestStage: stages[stages.length - 1],
        appliedAt,
        statusChangedAt: at(stages.length - 1),
      })
      .returning({ id: applications.id });

    await tx.insert(applicationEvents).values(
      stages.map((status, stage) => ({
        applicationId: created.id,
        status,
        createdAt: at(stage),
      })),
    );
  }
}

async function insertBilling(tx: Transaction, today: string) {
  const [plan] = await tx.select({ id: plans.id }).from(plans).where(eq(plans.slug, demoPlanSlug));

  if (!plan) return;

  await tx.insert(subscriptions).values({
    orgId: demoOrgId,
    planId: plan.id,
    status: "active",
    currentPeriodStart: today,
    currentPeriodEnd: addMonths(today, 12),
  });
}

export function createDemoOrganizationRepository(db: Database) {
  async function reset(today: string) {
    const offset = daysBetween(demoAnchor, today);

    await db.transaction(async (tx) => {
      await clearOrganization(tx);

      await tx
        .update(employeeAccess)
        .set({ email: null })
        .where(sql`lower(${employeeAccess.email}) = ${demoEmployeeEmail}`);

      await tx
        .insert(organizations)
        .values({ id: demoOrgId, name: demoOrgName, slug: demoOrgSlug, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: organizations.id,
          set: { name: demoOrgName, slug: demoOrgSlug, updatedAt: new Date() },
        });

      await tx
        .insert(teamMembers)
        .values(demoMembers.map((member) => ({ ...member, orgId: demoOrgId })));

      const caseIds = await insertCases(tx, offset);

      await insertEquipmentAndSurveys(tx, caseIds, offset);
      await insertProfile(tx, caseIds[demoProfileCase], today);
      await tx
        .insert(integrations)
        .values(demoIntegrations.map((item) => ({ ...item, orgId: demoOrgId })));
      await seedAutomationRules(tx, demoOrgId);
      await insertBilling(tx, today);
    });
  }

  async function lastResetDay() {
    const [org] = await db
      .select({ updatedAt: organizations.updatedAt })
      .from(organizations)
      .where(eq(organizations.id, demoOrgId));

    return org?.updatedAt ? saoPauloDate(org.updatedAt) : null;
  }

  return { reset, lastResetDay, clear: () => clearOrganization(db) };
}
