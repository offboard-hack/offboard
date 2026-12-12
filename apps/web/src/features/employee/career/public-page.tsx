import LinkSquare02Icon from "@hugeicons/core-free-icons/LinkSquare02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { publicPageQuery, resumeVersionsQuery, useSavePublicPage } from "@/entities/career";
import type { EmployeeAccount } from "@/entities/employee";
import { PortalFilter } from "@/shared/ui/select";
import { Label } from "@/shared/ui/shadcn/label";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import { Switch } from "@/shared/ui/shadcn/switch";
import { EmployeeError, EmployeePanel } from "../ui";
import { pageAddress, pageResumeOptions, pageVisits } from "./resume-versions-view";

export function PublicPagePanel({ account }: { account: EmployeeAccount }) {
  const page = useQuery(publicPageQuery(account));
  const versions = useQuery(resumeVersionsQuery(account));
  const save = useSavePublicPage(account);

  return (
    <EmployeePanel
      title="Página pública"
      description="Um endereço com o seu currículo para enviar a recrutadores. Só fica no ar enquanto você deixar publicado."
    >
      {page.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {page.data ? (
        <>
          <div className="flex items-start justify-between gap-4">
            <div className="grid gap-1">
              <Label htmlFor="public-page-enabled">Publicar minha página</Label>
              <p id="public-page-hint" className="text-sm text-muted-foreground">
                Mostra nome, título, resumo, experiências, formação, competências, idiomas, e-mail e
                links do currículo escolhido. Telefone e cidade ficam de fora.
              </p>
            </div>
            <Switch
              id="public-page-enabled"
              checked={page.data.enabled}
              disabled={save.isPending}
              aria-describedby="public-page-hint"
              onCheckedChange={(enabled) => save.mutate({ enabled })}
            />
          </div>
          {page.data.enabled ? (
            <a
              href={page.data.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-fit items-center gap-1.5 text-sm font-medium underline underline-offset-4 wrap-anywhere"
            >
              <HugeiconsIcon icon={LinkSquare02Icon} aria-hidden="true" className="size-4" />
              {pageAddress(page.data.url)}
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">
              Fora do ar. Quando publicar, o endereço será {pageAddress(page.data.url)}.
            </p>
          )}
          <div className="grid w-full max-w-sm gap-2">
            <Label htmlFor="public-page-resume">Currículo exibido</Label>
            <PortalFilter
              id="public-page-resume"
              label="Currículo exibido"
              className="w-full"
              disabled={save.isPending}
              value={page.data.resumeId ?? "base"}
              items={pageResumeOptions(versions.data ?? [])}
              onChange={(value) => save.mutate({ resumeId: value === "base" ? null : value })}
            />
          </div>
          <p className="text-sm text-muted-foreground">{pageVisits(page.data.week)}</p>
        </>
      ) : null}
      <EmployeeError message={page.error?.message ?? save.error?.message} />
    </EmployeePanel>
  );
}
