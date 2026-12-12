import Download01Icon from "@hugeicons/core-free-icons/Download01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/shared/ui/shadcn/button";
import { type PublicResume, publicResumePdfUrl } from "./query";
import { linkAddress, linkLabel, resumePeriod } from "./view";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t pt-6">
      <h2 className="text-xs font-bold tracking-widest text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Contact({ contact }: { contact: PublicResume["contact"] }) {
  if (!contact.email && contact.links.length === 0) return null;

  return (
    <ul aria-label="Contato" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {contact.email ? (
        <li>
          <a
            href={`mailto:${contact.email}`}
            className="font-medium underline underline-offset-4 wrap-anywhere"
          >
            {contact.email}
          </a>
        </li>
      ) : null}
      {contact.links.map((link) => {
        const address = linkAddress(link);

        return (
          <li key={link} className="wrap-anywhere">
            {address ? (
              <a
                href={address}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="font-medium underline underline-offset-4"
              >
                {linkLabel(link)}
              </a>
            ) : (
              link
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PublicResumePage({ slug, resume }: { slug: string; resume: PublicResume }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-5">
          <a href="/">
            <img src="/offboard-logo.svg" alt="Offboard" className="h-7 w-auto" />
          </a>
          <a
            href={publicResumePdfUrl(slug)}
            download
            className={buttonVariants({ variant: "outline" })}
          >
            <HugeiconsIcon icon={Download01Icon} aria-hidden="true" /> Baixar PDF
          </a>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-8 px-5 py-10">
        <div className="grid gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {resume.name}
          </h1>
          {resume.headline ? (
            <p className="text-lg text-pretty text-muted-foreground">{resume.headline}</p>
          ) : null}
          <Contact contact={resume.contact} />
        </div>
        {resume.summary ? (
          <Section title="Resumo">
            <p className="leading-relaxed text-pretty">{resume.summary}</p>
          </Section>
        ) : null}
        {resume.experiences.length ? (
          <Section title="Experiência">
            <ol className="grid gap-6">
              {resume.experiences.map((experience) => (
                <li
                  key={`${experience.company}-${experience.role}-${experience.start}`}
                  className="grid gap-2"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="font-bold">
                      {experience.role}
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {experience.company}
                      </span>
                    </h3>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {resumePeriod(experience.start, experience.end, "atual")}
                    </p>
                  </div>
                  {experience.bullets.length ? (
                    <ul className="grid list-disc gap-1.5 pl-5 leading-relaxed marker:text-muted-foreground">
                      {experience.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          </Section>
        ) : null}
        {resume.education.length ? (
          <Section title="Formação">
            <ul className="grid gap-3">
              {resume.education.map((education) => (
                <li
                  key={`${education.institution}-${education.degree}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                >
                  <p>
                    <span className="font-bold">{education.degree}</span>
                    <span className="text-muted-foreground"> · {education.institution}</span>
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {resumePeriod(education.start, education.end, "")}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {resume.skills.length ? (
          <Section title="Competências">
            <ul className="flex flex-wrap gap-2">
              {resume.skills.map((skill) => (
                <li key={skill} className="rounded-full bg-muted px-3 py-1 text-sm">
                  {skill}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {resume.languages.length ? (
          <Section title="Idiomas">
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {resume.languages.map((language) => (
                <li key={language.name}>
                  {language.name}
                  {language.level ? (
                    <span className="text-muted-foreground"> · {language.level}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </main>
      <footer className="border-t">
        <p className="mx-auto max-w-3xl px-5 py-6 text-sm text-muted-foreground">
          Página publicada por {resume.name} com o Offboard.
        </p>
      </footer>
    </div>
  );
}
