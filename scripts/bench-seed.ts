import { createClient } from "@offboard/db/client";
import { seedDatabase } from "@offboard/db/seed-database";
import { emptyEmployeePlan } from "@offboard/employee";
import {
  applications,
  automationRules,
  benefitAssignments,
  benefitPolicies,
  defaultOrgId,
  employeeAccess,
  equipment,
  exitSurveys,
  invoices,
  jobMatches,
  jobs,
  offboardingCases,
  plans,
  resumes,
  subscriptions,
  subtasks,
  talentProfiles,
  tasks,
  teamMembers,
  type ResumeContent,
} from "@offboard/db/schema";
import { eq, sql } from "drizzle-orm";

const departments = [
  "Tecnologia",
  "Produto",
  "Comercial",
  "Operações",
  "Financeiro",
  "Marketing",
] as const;

const roles = [
  "Engenheira de Software",
  "Analista de Dados",
  "Gerente de Produto",
  "Executivo de Contas",
  "Analista Financeiro",
  "Designer de Produto",
  "Coordenador de Operações",
  "Especialista de Marketing",
  "Analista de Suporte",
  "Líder Técnico",
] as const;

const teams = [
  "RH e DP",
  "TI",
  "Gestão",
  "Financeiro",
  "Jurídico",
  "Facilities",
  "Pessoa desligada",
] as const;

const taskStatuses = ["done", "in_progress", "todo"] as const;

const equipmentStatuses = [
  "with_person",
  "scheduled",
  "transit",
  "received",
  "inventory",
  "failed",
] as const;

const workModels = ["remote", "hybrid", "onsite"] as const;

const cities = [
  { city: "São Paulo", state: "SP" },
  { city: "Rio de Janeiro", state: "RJ" },
  { city: "Belo Horizonte", state: "MG" },
  { city: "Curitiba", state: "PR" },
  { city: "Florianópolis", state: "SC" },
] as const;

function mulberry32(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoDateOffset(daysOffset: number) {
  const date = new Date(Date.UTC(2026, 11, 12));
  date.setUTCDate(date.getUTCDate() + daysOffset);

  return date.toISOString().slice(0, 10);
}

function makeResumeContent(index: number, role: string) {
  return {
    headline: { id: `h-${index}`, text: `${role} Sênior` },
    summary: {
      id: `s-${index}`,
      text: `Profissional com experiência em ${role}, liderando entregas críticas e métricas de negócio.`,
    },
    experiences: [
      {
        id: `e-${index}-1`,
        company: `Empresa ${index % 20}`,
        role,
        start: "2022-01",
        end: "2026-11",
        bullets: [
          {
            id: `b-${index}-1`,
            text: "Reduziu tempo de entrega em 40% com automação de processos.",
          },
          {
            id: `b-${index}-2`,
            text: "Coordenou equipe multidisciplinar em projetos de alta escala.",
          },
        ],
      },
    ],
    education: [
      {
        id: `ed-${index}-1`,
        institution: "USP",
        degree: "Bacharelado",
        start: "2016-01",
        end: "2020-12",
      },
    ],
    skills: [
      { id: `sk-${index}-1`, name: "TypeScript" },
      { id: `sk-${index}-2`, name: "PostgreSQL" },
      { id: `sk-${index}-3`, name: "Liderança" },
    ],
    languages: [{ id: `lg-${index}-1`, name: "Inglês", level: "Avançado" }],
    contact: {
      email: `talent.${index}@example.com`,
      phone: "+55 11 99999-0000",
      city: "São Paulo",
      links: [],
    },
  } satisfies ResumeContent;
}

async function main() {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is required");
  }

  const mode = process.argv.includes("--base") ? "base" : "scale";
  const db = createClient(url);

  console.log(`Seeding database in ${mode} mode...`);
  await db.delete(benefitPolicies);
  await seedDatabase(db);

  if (mode === "base") {
    await db.execute(sql`ANALYZE`);
    console.log("Base seed complete.");
    process.exit(0);
  }

  const rand = mulberry32(20261212);
  const caseCount = 500;
  const tasksPerCase = 12;
  const subtasksPerTask = 3;

  const caseValues = Array.from({ length: caseCount }, (_, i) => ({
    orgId: defaultOrgId,
    name: `Colaborador Bench ${String(i + 1).padStart(4, "0")}`,
    role: roles[i % roles.length],
    department: departments[i % departments.length],
    deadline: isoDateOffset(Math.floor(rand() * 180) - 90),
  }));

  const insertedCases = await db
    .insert(offboardingCases)
    .values(caseValues)
    .returning({ id: offboardingCases.id });

  const taskValues: (typeof tasks.$inferInsert)[] = [];

  for (let c = 0; c < insertedCases.length; c++) {
    const caseId = insertedCases[c].id;

    for (let t = 0; t < tasksPerCase; t++) {
      const r = rand();
      const status = r < 0.45 ? taskStatuses[0] : r < 0.7 ? taskStatuses[1] : taskStatuses[2];

      taskValues.push({
        orgId: defaultOrgId,
        caseId,
        title: `Etapa ${t + 1} do desligamento — ${teams[t % teams.length]}`,
        team: teams[t % teams.length],
        status,
        description: `Descrição detalhada da tarefa ${t + 1} para acompanhamento interno.`,
        dueDate: isoDateOffset(Math.floor(rand() * 60) - 30),
        position: t,
        phase: t < 4 ? "before" : t < 8 ? "day" : "after",
      });
    }
  }

  const insertedTaskIds: string[] = [];

  for (let i = 0; i < taskValues.length; i += 1000) {
    const batch = await db
      .insert(tasks)
      .values(taskValues.slice(i, i + 1000))
      .returning({ id: tasks.id });

    for (const row of batch) insertedTaskIds.push(row.id);
  }

  const subtaskValues: (typeof subtasks.$inferInsert)[] = [];

  for (const taskId of insertedTaskIds) {
    for (let s = 0; s < subtasksPerTask; s++) {
      subtaskValues.push({
        orgId: defaultOrgId,
        taskId,
        title: `Verificação ${s + 1}`,
        done: rand() < 0.5,
        position: s,
      });
    }
  }

  for (let i = 0; i < subtaskValues.length; i += 2000) {
    await db.insert(subtasks).values(subtaskValues.slice(i, i + 2000));
  }

  const accessValues: (typeof employeeAccess.$inferInsert)[] = insertedCases
    .slice(0, 250)
    .map((c, i) => ({
      orgId: defaultOrgId,
      caseId: c.id,
      email: `colab.bench.${i + 1}@empresa.com`,
      personalEmail: `pessoal.bench.${i + 1}@example.com`,
      plan: {
        ...emptyEmployeePlan,
        officeAddress: "Av. Paulista, 1000 - São Paulo, SP",
        equipment: [
          {
            code: `BENCH-${String(i + 1).padStart(4, "0")}`,
            title: "MacBook Pro 14",
            model: "MacBook Pro 14",
          },
        ],
      },
      revision: 1,
    }));

  await db.insert(employeeAccess).values(accessValues);

  const equipmentValues: (typeof equipment.$inferInsert)[] = insertedCases.map((c, i) => ({
    orgId: defaultOrgId,
    caseId: c.id,
    item: i % 2 === 0 ? "MacBook Pro 14" : "Monitor Dell 27",
    tag: `BENCH-${String(i + 1).padStart(4, "0")}`,
    fromEmployeePlan: i < 250,
    returnMethod: i % 2 === 0 ? "pickup" : "in_person",
    scheduledDate: i % 3 === 0 ? isoDateOffset(Math.floor(rand() * 30)) : null,
    status: equipmentStatuses[i % equipmentStatuses.length],
  }));

  await db.insert(equipment).values(equipmentValues);

  const surveyValues: (typeof exitSurveys.$inferInsert)[] = insertedCases
    .slice(0, 200)
    .map((c, i) => ({
      orgId: defaultOrgId,
      caseId: c.id,
      npsScore: Math.floor(rand() * 11),
      responses: {
        comment: `Comentário de feedback do colaborador ${i + 1} sobre o processo de transição e suporte.`,
        clarity: 4,
        support: 5,
      },
      topics: i % 2 === 0 ? ["comunicação", "suporte"] : ["prazos", "benefícios"],
    }));

  await db.insert(exitSurveys).values(surveyValues);

  const allPlans = await db.select({ id: plans.id }).from(plans);
  const defaultPlanId = allPlans[0]?.id ?? null;

  if (defaultPlanId) {
    await db
      .insert(benefitPolicies)
      .values({
        orgId: defaultOrgId,
        defaultPlanId,
        benefitDurationMonths: 6,
        rules: [],
      })
      .onConflictDoNothing();
  }

  const profileValues: (typeof talentProfiles.$inferInsert)[] = insertedCases
    .slice(0, 200)
    .map((c, i) => ({
      orgId: defaultOrgId,
      caseId: c.id,
      personalEmail: `talent.bench.${i + 1}@example.com`,
      name: `Colaborador Bench ${String(i + 1).padStart(4, "0")}`,
      sponsoredUntil: isoDateOffset(180),
      termsAcceptedAt: new Date(),
      firstSignedInAt: i < 140 ? new Date() : null,
      shareOutcomeWithHr: i % 2 === 0,
    }));

  const insertedProfiles = await db
    .insert(talentProfiles)
    .values(profileValues)
    .returning({ id: talentProfiles.id });

  const resumeValues: (typeof resumes.$inferInsert)[] = insertedProfiles.map((p, i) => ({
    profileId: p.id,
    kind: "base" as const,
    content: makeResumeContent(i, roles[i % roles.length]),
    score: 65 + (i % 30),
    scoredAt: new Date(),
  }));

  await db.insert(resumes).values(resumeValues);

  if (allPlans.length > 0) {
    const assignmentValues: (typeof benefitAssignments.$inferInsert)[] = insertedProfiles.map(
      (p, i) => {
        const plan = allPlans[i % allPlans.length];

        return {
          orgId: defaultOrgId,
          profileId: p.id,
          assignedPlanId: plan.id,
          effectivePlanId: plan.id,
          source: "default" as const,
          validUntil: isoDateOffset(180),
        };
      },
    );

    await db.insert(benefitAssignments).values(assignmentValues);
  }

  const jobValues: (typeof jobs.$inferInsert)[] = Array.from({ length: 500 }, (_, i) => {
    const loc = cities[i % cities.length];

    return {
      origin: "external" as const,
      source: "greenhouse",
      sourceKey: `bench-job-${i + 1}`,
      title: `${roles[i % roles.length]} ${i % 3 === 0 ? "Sênior" : "Pleno"}`,
      company: `Tech Brasil ${(i % 40) + 1}`,
      workModel: workModels[i % workModels.length],
      city: loc.city,
      state: loc.state,
      salaryMinCents: 900_000 + (i % 10) * 100_000,
      salaryMaxCents: 1_500_000 + (i % 10) * 150_000,
      url: `https://boards.greenhouse.io/bench/jobs/${i + 1}`,
      description: `Vaga para ${roles[i % roles.length]} atuando em projetos estratégicos de tecnologia e produto.`,
      postedAt: new Date(Date.now() - (i % 45) * 86_400_000),
    };
  });

  const insertedJobs = await db.insert(jobs).values(jobValues).returning({ id: jobs.id });

  const appValues: (typeof applications.$inferInsert)[] = [];

  for (let i = 0; i < 1000; i++) {
    const profile = insertedProfiles[i % insertedProfiles.length];
    const job = insertedJobs[(i * 7) % insertedJobs.length];
    const r = rand();

    const furthestStage =
      r < 0.5 ? "sent" : r < 0.75 ? "in_review" : r < 0.92 ? "interview" : "offer";

    appValues.push({
      profileId: profile.id,
      jobId: job.id,
      status: furthestStage,
      furthestStage,
      appliedAt: new Date(Date.now() - (i % 30) * 86_400_000),
      statusChangedAt: new Date(Date.now() - (i % 15) * 86_400_000),
    });
  }

  await db.insert(applications).values(appValues).onConflictDoNothing();

  const [primaryProfile] = await db
    .select({ id: talentProfiles.id })
    .from(talentProfiles)
    .where(eq(talentProfiles.orgId, defaultOrgId))
    .limit(1);

  if (primaryProfile) {
    const [primaryResume] = await db
      .select({ updatedAt: resumes.updatedAt, createdAt: resumes.createdAt })
      .from(resumes)
      .where(eq(resumes.profileId, primaryProfile.id))
      .limit(1);

    if (primaryResume) {
      const resumeTs = primaryResume.updatedAt ?? primaryResume.createdAt ?? new Date();

      const matchValues = insertedJobs.slice(0, 200).map((job, i) => ({
        profileId: primaryProfile.id,
        jobId: job.id,
        score: 40 + (i % 60),
        reasons: ["Experiência compatível", "Localização adequada"],
        resumeUpdatedAt: resumeTs,
        computedAt: resumeTs,
      }));

      await db.insert(jobMatches).values(matchValues).onConflictDoNothing();
    }
  }

  const [sub] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.orgId, defaultOrgId))
    .limit(1);

  if (sub) {
    const invoiceValues: (typeof invoices.$inferInsert)[] = Array.from({ length: 48 }, (_, i) => ({
      orgId: defaultOrgId,
      subscriptionId: sub.id,
      amountCents: 299_000,
      status: "paid" as const,
      dueDate: isoDateOffset(-30 * (i + 1)),
      paidAt: new Date(Date.now() - 30 * (i + 1) * 86_400_000),
    }));

    await db.insert(invoices).values(invoiceValues);
  }

  const memberValues: (typeof teamMembers.$inferInsert)[] = Array.from({ length: 25 }, (_, i) => ({
    orgId: defaultOrgId,
    name: `Membro Equipe ${i + 1}`,
    email: `equipe.bench.${i + 1}@offboard.com`,
    role: i % 3 === 0 ? "rh" : i % 3 === 1 ? "gestor" : "visualizador",
  }));

  await db.insert(teamMembers).values(memberValues).onConflictDoNothing();

  const ruleValues: (typeof automationRules.$inferInsert)[] = Array.from(
    { length: 15 },
    (_, i) => ({
      orgId: defaultOrgId,
      name: `Regra de automação ${i + 1}`,
      trigger: "task.status_changed" as const,
      conditions: { status: "done" },
      actions: [{ type: "email", to: "rh@offboard.com" }],
      enabled: i % 2 === 0,
    }),
  );

  await db.insert(automationRules).values(ruleValues);

  await db.execute(sql`ANALYZE`);
  console.log(
    `Scale seed complete: ${caseCount} cases, ${taskValues.length} tasks, ${subtaskValues.length} subtasks, ${equipmentValues.length} equipment, ${jobValues.length} jobs.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
