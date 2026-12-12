import { z } from "zod";

const resumeFields = z.object({
  name: z.string().trim().max(1200),
  headline: z.string().trim().max(1200),
  summary: z.string().trim().max(1200),
  launchResult: z.string().trim().max(1200),
  campaignResult: z.string().trim().max(1200),
  skills: z.string().trim().max(1200),
});

const versionLabelSchema = z.string().trim().min(3, "Dê um nome à versão.");

const interviewSchema = z.object({
  date: z.iso.date(),
  time: z.string(),
  title: z.string(),
  format: z.string(),
  instructions: z.string(),
});

const applicationStatus = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sent") }),
  z.object({ kind: z.literal("review") }),
  z.object({ kind: z.literal("reply") }),
  z.object({ kind: z.literal("interview"), interview: interviewSchema }),
  z.object({ kind: z.literal("offer") }),
]);

const versionSchema = z.object({
  id: z.string(),
  label: versionLabelSchema,
  company: z.string(),
  match: z.number().min(0).max(100).nullable(),
  resume: resumeFields,
  updatedAt: z.iso.date(),
});

const applicationSchema = z.object({
  id: z.string(),
  jobId: z.string().nullable(),
  versionId: z.string().nullable(),
  title: z.string(),
  company: z.string(),
  color: z.string(),
  appliedAt: z.iso.date(),
  status: applicationStatus,
});

export const careerSchema = z.object({
  base: resumeFields,
  baseUpdatedAt: z.iso.date(),
  versions: z.array(versionSchema).max(100),
  applications: z.array(applicationSchema).max(200),
  published: z.boolean(),
});

type CareerData = z.infer<typeof careerSchema>;

export const jobSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(200),
  company: z.string().min(1).max(200),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  location: z.string().max(200),
  mode: z.enum(["hybrid", "remote"]),
  salary: z.string().max(100),
  source: z.enum(["board", "cohort", "recruiter"]),
  description: z.string().max(1200),
  requirements: z.array(z.tuple([z.string().max(120), z.number().min(0).max(100)])).max(20),
});

export function emptyCareer(name: string, date: string) {
  return {
    base: { name, headline: "", summary: "", launchResult: "", campaignResult: "", skills: "" },
    baseUpdatedAt: date,
    versions: [],
    applications: [],
    published: false,
  } satisfies CareerData;
}
