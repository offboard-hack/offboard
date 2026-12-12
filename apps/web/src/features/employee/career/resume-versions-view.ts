import type { CareerJob, PublicPage, ResumeVersion, ResumeVersionChange } from "@/entities/career";

type VersionState = Pick<ResumeVersion, "status" | "application">;

export function versionStatus(version: VersionState) {
  if (version.application) return { label: "Usada em candidatura", tone: "outline" } as const;

  return version.status === "ready"
    ? ({ label: "Pronta", tone: "status-success" } as const)
    : ({ label: "Rascunho", tone: "secondary" } as const);
}

export function versionEditable(version: VersionState) {
  return version.application === null;
}

export function versionCanBeReady(version: VersionState) {
  return version.application === null && version.status === "draft";
}

export function versionScore(matchScore: number | null) {
  return matchScore === null ? null : `${Math.round(matchScore)}% compatível`;
}

export function tailorableJobs(
  jobs: Pick<CareerJob, "id" | "title" | "company" | "applied">[],
  versions: Pick<ResumeVersion, "job">[],
) {
  const withVersion = new Set(versions.map((version) => version.job.id));

  return jobs.flatMap((job) =>
    job.applied
      ? []
      : [
          {
            value: job.id,
            label: `${job.title} · ${job.company}${withVersion.has(job.id) ? " (substitui a versão atual)" : ""}`,
          },
        ],
  );
}

const changeKinds: Record<ResumeVersionChange["kind"], string> = {
  headline: "Título",
  summary: "Resumo",
  bullet: "Experiência",
};

export const shownChanges = 4;

export function changeSummary(changes: ResumeVersionChange[]) {
  return {
    shown: changes.slice(0, shownChanges).map((change) => ({
      ...change,
      label: changeKinds[change.kind],
    })),
    hidden: Math.max(0, changes.length - shownChanges),
  };
}

export function pageResumeOptions(versions: Pick<ResumeVersion, "id" | "status" | "job">[]) {
  return [
    { value: "base", label: "Currículo base" },
    ...versions.flatMap((version) =>
      version.status === "ready"
        ? [{ value: version.id, label: `Versão para ${version.job.title}` }]
        : [],
    ),
  ];
}

export function pageVisits(week: PublicPage["week"]) {
  if (week.visits === 0) return "Nenhuma visita nos últimos 7 dias.";

  const visits = week.visits === 1 ? "1 visita" : `${week.visits} visitas`;

  const recruiters =
    week.recruiterVisits === 1 ? "1 de recrutador" : `${week.recruiterVisits} de recrutadores`;

  return `${visits} nos últimos 7 dias, ${recruiters}.`;
}

export function pageAddress(url: string) {
  return url.replace(/^https?:\/\//, "");
}
