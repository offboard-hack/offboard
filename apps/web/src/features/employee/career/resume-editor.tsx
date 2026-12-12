import { useState } from "react";
import { Button } from "@/shared/ui/shadcn/button";
import { EmployeeError, EmployeePanel } from "../ui";
import { isEmptyDraft, type ResumeDraft, type SectionId } from "./resume-onboarding";
import { SectionList, SectionSheet } from "./resume-sections";

export function ResumeEditor({
  title,
  description,
  content,
  pending,
  error,
  onSave,
  onCancel,
}: {
  title: string;
  description: string;
  content: ResumeDraft;
  pending: boolean;
  error?: string;
  onSave: (content: ResumeDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(content);
  const [section, setSection] = useState<SectionId | null>(null);
  const empty = isEmptyDraft(draft);

  return (
    <EmployeePanel title={title} description={description}>
      <SectionList draft={draft} onOpen={setSection} />
      {empty ? (
        <p className="text-sm text-muted-foreground">
          Preencha o título ou uma experiência para salvar.
        </p>
      ) : null}
      <EmployeeError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || empty} onClick={() => onSave(draft)}>
          {pending ? "Salvando…" : "Salvar alterações"}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
      {section ? (
        <SectionSheet
          key={section}
          section={section}
          draft={draft}
          onSave={(next) => {
            setDraft(next);
            setSection(null);
          }}
          onClose={() => setSection(null)}
        />
      ) : null}
    </EmployeePanel>
  );
}
