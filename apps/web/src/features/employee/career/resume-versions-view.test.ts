import { expect, it } from "vitest";
import {
  changeSummary,
  pageAddress,
  pageResumeOptions,
  pageVisits,
  shownChanges,
  tailorableJobs,
  versionCanBeReady,
  versionEditable,
  versionScore,
  versionStatus,
} from "./resume-versions-view";

const application = { id: "a1", status: "sent" as const, appliedAt: "2026-12-01T12:00:00.000Z" };

it("labels a version by its status and whether a candidacy used it", () => {
  expect(versionStatus({ status: "draft", application: null })).toEqual({
    label: "Rascunho",
    tone: "secondary",
  });
  expect(versionStatus({ status: "ready", application: null })).toEqual({
    label: "Pronta",
    tone: "status-success",
  });
  expect(versionStatus({ status: "ready", application })).toEqual({
    label: "Usada em candidatura",
    tone: "outline",
  });
});

it("locks a version once a candidacy used it", () => {
  expect(versionEditable({ status: "draft", application: null })).toBe(true);
  expect(versionEditable({ status: "ready", application })).toBe(false);
  expect(versionCanBeReady({ status: "draft", application: null })).toBe(true);
  expect(versionCanBeReady({ status: "ready", application: null })).toBe(false);
  expect(versionCanBeReady({ status: "draft", application })).toBe(false);
});

it("rounds the match score and hides a missing one", () => {
  expect(versionScore(91.6)).toBe("92% compatível");
  expect(versionScore(null)).toBeNull();
});

it("offers the jobs without a candidacy and flags the ones that already have a version", () => {
  const jobs = [
    { id: "j1", title: "Analista de Produto", company: "Nuvem", applied: false },
    { id: "j2", title: "Analista de Dados", company: "Aurora", applied: true },
    { id: "j3", title: "Pessoa de Marketing", company: "Lume", applied: false },
  ];

  expect(
    tailorableJobs(jobs, [{ job: { id: "j3", title: "Pessoa de Marketing", company: "Lume" } }]),
  ).toEqual([
    { value: "j1", label: "Analista de Produto · Nuvem" },
    { value: "j3", label: "Pessoa de Marketing · Lume (substitui a versão atual)" },
  ]);
});

it("shows the first changes and counts the rest", () => {
  const change = (kind: "headline" | "summary" | "bullet", index: number) => ({
    nodeId: `n${index}`,
    kind,
    before: `antes ${index}`,
    after: `depois ${index}`,
  });

  const changes = [
    change("headline", 0),
    change("summary", 1),
    change("bullet", 2),
    change("bullet", 3),
    change("bullet", 4),
    change("bullet", 5),
  ];

  const summary = changeSummary(changes);

  expect(summary.shown).toHaveLength(shownChanges);
  expect(summary.shown.map((item) => item.label)).toEqual([
    "Título",
    "Resumo",
    "Experiência",
    "Experiência",
  ]);
  expect(summary.hidden).toBe(2);
  expect(changeSummary(changes.slice(0, 2)).hidden).toBe(0);
});

it("lets the public page show the base résumé or a ready version", () => {
  const job = { id: "j1", title: "Analista de Produto", company: "Nuvem" };

  expect(
    pageResumeOptions([
      { id: "v1", status: "ready", job },
      { id: "v2", status: "draft", job },
    ]),
  ).toEqual([
    { value: "base", label: "Currículo base" },
    { value: "v1", label: "Versão para Analista de Produto" },
  ]);
});

it("summarizes the visits of the week", () => {
  const days: { day: string; visits: number; recruiterVisits: number }[] = [];

  expect(pageVisits({ days, visits: 0, recruiterVisits: 0 })).toBe(
    "Nenhuma visita nos últimos 7 dias.",
  );
  expect(pageVisits({ days, visits: 1, recruiterVisits: 1 })).toBe(
    "1 visita nos últimos 7 dias, 1 de recrutador.",
  );
  expect(pageVisits({ days, visits: 12, recruiterVisits: 3 })).toBe(
    "12 visitas nos últimos 7 dias, 3 de recrutadores.",
  );
});

it("drops the protocol from the page address", () => {
  expect(pageAddress("https://app.off-board.xyz/p/marina-lopes")).toBe(
    "app.off-board.xyz/p/marina-lopes",
  );
  expect(pageAddress("http://localhost:5173/p/marina")).toBe("localhost:5173/p/marina");
});
