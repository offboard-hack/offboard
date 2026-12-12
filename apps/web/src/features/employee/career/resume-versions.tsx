import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import Download01Icon from "@hugeicons/core-free-icons/Download01Icon";
import PencilEdit02Icon from "@hugeicons/core-free-icons/PencilEdit02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  careerJobsQuery,
  type ResumeVersion,
  type ResumeVersionChange,
  resumePdfUrl,
  resumeVersionsQuery,
  useMarkVersionReady,
  useTailorResume,
} from "@/entities/career";
import type { EmployeeAccount } from "@/entities/employee";
import { PortalFilter } from "@/shared/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/shadcn/alert";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Button, buttonVariants } from "@/shared/ui/shadcn/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn/dialog";
import { Label } from "@/shared/ui/shadcn/label";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import { Spinner } from "@/shared/ui/shadcn/spinner";
import { EmployeeEmpty, EmployeeError, EmployeePanel } from "../ui";
import { careerDate } from "./labels";
import {
  changeSummary,
  tailorableJobs,
  versionCanBeReady,
  versionEditable,
  versionScore,
  versionStatus,
} from "./resume-versions-view";

type Created = { version: ResumeVersion; diff: ResumeVersionChange[] };

function NewVersionDialog({
  account,
  versions,
  close,
  onCreated,
}: {
  account: EmployeeAccount;
  versions: ResumeVersion[];
  close: () => void;
  onCreated: (created: Created) => void;
}) {
  const compatible = useQuery(careerJobsQuery(account, "compatible", undefined, 1, true));
  const compatibleOptions = tailorableJobs(compatible.data?.items ?? [], versions);
  const widened = compatible.isSuccess && compatibleOptions.length === 0;

  const open = useQuery({
    ...careerJobsQuery(account, "all", undefined, 1, true),
    enabled: widened,
  });

  const jobs = widened ? open : compatible;
  const options = widened ? tailorableJobs(open.data?.items ?? [], versions) : compatibleOptions;
  const tailor = useTailorResume(account);
  const [jobId, setJobId] = useState("");

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !tailor.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova versão</DialogTitle>
          <DialogDescription>
            Escolha a vaga. A IA reescreve o título, o resumo e os destaques do currículo base para
            ela, sem inventar informações.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid grid-cols-1 gap-4">
          {jobs.isPending ? <Skeleton className="h-11 w-full" /> : null}
          <EmployeeError message={jobs.error?.message} />
          {jobs.data && options.length === 0 ? (
            <EmployeeEmpty>
              Nenhuma vaga aberta sem candidatura agora. Novas vagas chegam todo dia.
            </EmployeeEmpty>
          ) : null}
          {options.length ? (
            <div className="grid grid-cols-1 gap-2">
              <Label htmlFor="version-job">Vaga</Label>
              <PortalFilter
                id="version-job"
                label="Vaga"
                className="w-full"
                placeholder="Escolha uma vaga"
                disabled={tailor.isPending}
                value={jobId}
                items={options}
                onChange={setJobId}
              />
            </div>
          ) : null}
          {tailor.isPending ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner className="size-4" /> A IA está adaptando seu currículo. Leva alguns
              segundos.
            </p>
          ) : null}
          <EmployeeError message={tailor.error?.message} />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" disabled={tailor.isPending} onClick={close}>
            Cancelar
          </Button>
          <Button
            disabled={jobId === "" || tailor.isPending}
            onClick={() => tailor.mutate(jobId, { onSuccess: onCreated })}
          >
            <HugeiconsIcon icon={Add01Icon} aria-hidden="true" />
            {tailor.isPending ? "Criando…" : "Criar versão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreatedNotice({ created }: { created: Created }) {
  const { shown, hidden } = changeSummary(created.diff);

  return (
    <Alert role="status">
      <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden="true" />
      <AlertTitle>Versão criada para {created.version.job.title}</AlertTitle>
      <AlertDescription className="grid gap-2">
        {shown.length ? (
          <>
            <p>O que a IA mudou em relação ao currículo base:</p>
            <ul className="grid gap-2">
              {shown.map((change) => (
                <li key={change.nodeId} className="grid gap-0.5">
                  <span className="font-medium text-foreground">{change.label}</span>
                  {change.before ? (
                    <span className="line-through wrap-anywhere">{change.before}</span>
                  ) : null}
                  <span className="text-foreground wrap-anywhere">{change.after}</span>
                </li>
              ))}
            </ul>
            {hidden ? <p>E mais {hidden} trechos. Abra Editar para ver a versão inteira.</p> : null}
          </>
        ) : (
          <p>O currículo base já estava alinhado à vaga. Revise e marque como pronta.</p>
        )}
      </AlertDescription>
    </Alert>
  );
}

function VersionRow({
  version,
  busy,
  onEdit,
  onReady,
}: {
  version: ResumeVersion;
  busy: boolean;
  onEdit: () => void;
  onReady: () => void;
}) {
  const status = versionStatus(version);
  const score = versionScore(version.matchScore);

  return (
    <li className="grid gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium wrap-anywhere">{version.job.title}</p>
        <Badge variant={status.tone}>{status.label}</Badge>
        {score ? <Badge variant="outline">{score}</Badge> : null}
      </div>
      <p className="text-sm text-muted-foreground wrap-anywhere">
        {version.job.company} · Atualizada em {careerDate(version.updatedAt)}
      </p>
      {version.application ? (
        <p className="text-sm text-muted-foreground">
          Enviada na candidatura de {careerDate(version.application.appliedAt)}. Não pode mais ser
          alterada.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {versionEditable(version) ? (
          <Button variant="outline" disabled={busy} onClick={onEdit}>
            <HugeiconsIcon icon={PencilEdit02Icon} aria-hidden="true" /> Editar
          </Button>
        ) : null}
        <a
          href={resumePdfUrl(version.id)}
          download
          className={buttonVariants({ variant: "outline" })}
          aria-label={`Baixar PDF da versão para ${version.job.title}`}
        >
          <HugeiconsIcon icon={Download01Icon} aria-hidden="true" /> PDF
        </a>
        {versionCanBeReady(version) ? (
          <Button variant="ghost" disabled={busy} onClick={onReady}>
            <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden="true" />
            {busy ? "Marcando…" : "Marcar como pronta"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function ResumeVersions({
  account,
  onEdit,
}: {
  account: EmployeeAccount;
  onEdit: (version: ResumeVersion) => void;
}) {
  const versions = useQuery(resumeVersionsQuery(account));
  const ready = useMarkVersionReady(account);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  return (
    <EmployeePanel
      title="Uma versão para cada vaga"
      description="A IA adapta o currículo base à vaga que você escolher. Você revisa, edita e baixa o PDF quando quiser compartilhar."
    >
      <Button className="w-fit" onClick={() => setCreating(true)}>
        <HugeiconsIcon icon={Add01Icon} aria-hidden="true" /> Nova versão
      </Button>
      {created ? <CreatedNotice created={created} /> : null}
      {versions.isPending ? <Skeleton className="h-24 w-full" /> : null}
      <EmployeeError message={versions.error?.message} />
      {versions.data?.length === 0 ? (
        <EmployeeEmpty>
          Nenhuma versão ainda. Crie a primeira a partir de uma vaga compatível.
        </EmployeeEmpty>
      ) : null}
      <ul className="divide-y">
        {versions.data?.map((version) => (
          <VersionRow
            key={version.id}
            version={version}
            busy={ready.isPending && ready.variables === version.id}
            onEdit={() => onEdit(version)}
            onReady={() => ready.mutate(version.id)}
          />
        ))}
      </ul>
      <EmployeeError message={ready.error?.message} />
      {creating ? (
        <NewVersionDialog
          account={account}
          versions={versions.data ?? []}
          close={() => setCreating(false)}
          onCreated={(result) => {
            setCreated(result);
            setCreating(false);
          }}
        />
      ) : null}
    </EmployeePanel>
  );
}
