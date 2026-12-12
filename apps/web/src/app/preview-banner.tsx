import { Link } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { previewRefusal } from "@/shared/lib/preview";
import { buttonVariants } from "@/shared/ui/shadcn/button";

const otherPortal = buttonVariants({ size: "sm", variant: "outline" });

function RefusalNotice() {
  const refused = useSyncExternalStore(previewRefusal.subscribe, previewRefusal.shown, () => false);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-4 z-60 flex justify-center px-4"
    >
      {refused && (
        <p className="rounded-4xl bg-foreground px-4 py-2 text-center text-sm font-medium text-background shadow-lg motion-safe:animate-in motion-safe:fade-in-0">
          Isto é uma demonstração: a alteração não foi salva.
        </p>
      )}
    </div>
  );
}

export function PreviewBanner({ portal }: { portal: "rh" | "colaborador" }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-muted px-4 py-2 text-sm">
      <p className="min-w-0 flex-1 basis-64">
        Demonstração com dados fictícios. Navegue à vontade: nada do que você alterar é salvo.
      </p>
      <div className="flex flex-wrap gap-2">
        {portal === "rh" ? (
          <Link to="/colaborador" className={otherPortal}>
            Ver portal do colaborador
          </Link>
        ) : (
          <Link to="/desligamentos" className={otherPortal}>
            Ver portal do RH
          </Link>
        )}
        <a href="/cadastro" className={buttonVariants({ size: "sm" })}>
          Criar conta
        </a>
      </div>
      <RefusalNotice />
    </div>
  );
}
