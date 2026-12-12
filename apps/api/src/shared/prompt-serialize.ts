import type { ResumeContent } from "@offboard/db/schema";
import { clipText } from "./storable-text.js";
import { escapeUntrustedTags } from "./untrusted-json.js";

const headingLimit = 300;
const descriptionLimit = 6_000;

export function plainResumeData(content: ResumeContent) {
  return {
    headline: content.headline.text,
    summary: content.summary.text,
    experiences: content.experiences.map((experience) => ({
      company: experience.company,
      role: experience.role,
      start: experience.start,
      end: experience.end,
      bullets: experience.bullets.map((bullet) => bullet.text),
    })),
    education: content.education.map((education) => ({
      institution: education.institution,
      degree: education.degree,
      start: education.start,
      end: education.end,
    })),
    skills: content.skills.map((skill) => skill.name),
    languages: content.languages.map((language) => ({
      name: language.name,
      level: language.level,
    })),
  };
}

export function serializePlainResume(content: ResumeContent, tags: string[], limit: number) {
  const json = JSON.stringify(plainResumeData(content), null, 2);

  return clipText(escapeUntrustedTags(json, tags), limit);
}

export function serializeJobPrompt(job: { title: string; company: string; description: string }) {
  const json = JSON.stringify(
    {
      title: clipText(job.title, headingLimit),
      company: clipText(job.company, headingLimit),
      description: clipText(job.description, descriptionLimit),
    },
    null,
    2,
  );

  return escapeUntrustedTags(json, ["resume", "job"]);
}
