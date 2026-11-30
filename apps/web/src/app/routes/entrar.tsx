import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { SignInPage } from "@/features/sign-in/sign-in-page";
import { getApiClient } from "@/shared/lib/api-client";

export const Route = createFileRoute("/entrar")({
  validateSearch: z.object({
    voltar: z.string().optional().catch(undefined),
    acesso: z.literal("revogado").optional().catch(undefined),
    error: z.string().optional().catch(undefined),
    demo: z
      .union([z.literal(1), z.literal("1")])
      .optional()
      .catch(undefined),
  }),
  beforeLoad: async ({ search }) => {
    if (search.demo === undefined) return;

    const { status } = await getApiClient().api.session.get();

    if (status === 200) throw redirect({ to: "/desligamentos", replace: true });
  },
  head: () => ({
    meta: [{ title: "Entrar · Offboard" }, { name: "referrer", content: "no-referrer" }],
  }),
  component: SignInRoute,
});

function SignInRoute() {
  const { voltar, acesso, error, demo } = Route.useSearch();

  return (
    <SignInPage
      returnPath={voltar}
      revoked={acesso === "revogado"}
      invalidLink={!!error}
      demo={demo !== undefined}
      employeeLink={
        <div className="grid justify-items-start gap-2">
          <Link
            to="/cadastro"
            className="font-bold text-primary underline-offset-4 hover:underline"
          >
            Criar uma organização
          </Link>
          <Link
            to="/colaborador/entrar"
            className="font-bold text-primary underline-offset-4 hover:underline"
          >
            Acessar minha jornada de colaborador
          </Link>
        </div>
      }
    />
  );
}
