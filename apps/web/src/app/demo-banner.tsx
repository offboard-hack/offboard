import { demoEmployeeEmail } from "@offboard/access";
import { useHydrated } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { requestEmployeeCode } from "@/features/employee/auth";
import { verifyEmployeeCode } from "@/features/employee/login";
import { signInAsDemo } from "@/features/sign-in/demo-sign-in";
import { notifySessionChange } from "@/shared/lib/session-change";
import { Button } from "@/shared/ui/shadcn/button";
import { Spinner } from "@/shared/ui/shadcn/spinner";

export function DemoBanner() {
  const hydrated = useHydrated();

  const collaborator = useMutation({
    mutationFn: () =>
      signInAsDemo({ request: requestEmployeeCode, verify: verifyEmployeeCode }, demoEmployeeEmail),
    onSuccess: (failure) => {
      if (failure !== undefined) return;

      notifySessionChange();
      window.location.assign("/colaborador");
    },
  });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-muted px-4 py-2 text-sm">
      <p className="min-w-0 flex-1">
        Conta demo · os dados voltam ao original todo dia. Convites, integrações, cobranças e
        exclusões ficam bloqueados.
      </p>
      {collaborator.data ? (
        <p role="alert" className="text-destructive">
          {collaborator.data}
        </p>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!hydrated || collaborator.isPending}
        onClick={() => collaborator.mutate()}
      >
        {collaborator.isPending ? <Spinner aria-hidden="true" /> : null}
        Ver como colaborador
      </Button>
    </div>
  );
}
