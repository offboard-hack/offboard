import { createFileRoute, Link } from "@tanstack/react-router";
import { SignUpPage } from "@/features/sign-in/sign-up-page";

export const Route = createFileRoute("/cadastro")({
  head: () => ({
    meta: [
      { title: "Criar organização no portal · Offboard" },
      {
        name: "description",
        content:
          "Cadastre sua empresa na Offboard e organize desligamentos com checklist automático, devolução de equipamentos e transição de carreira.",
      },
      { property: "og:url", content: "https://app.off-board.xyz/cadastro" },
      { property: "og:title", content: "Criar organização no portal · Offboard" },
      {
        property: "og:description",
        content:
          "Cadastre sua empresa na Offboard e organize desligamentos com checklist automático, devolução de equipamentos e transição de carreira.",
      },
      { name: "twitter:title", content: "Criar organização no portal · Offboard" },
      {
        name: "twitter:description",
        content:
          "Cadastre sua empresa na Offboard e organize desligamentos com checklist automático, devolução de equipamentos e transição de carreira.",
      },
    ],
    links: [{ rel: "canonical", href: "https://app.off-board.xyz/cadastro" }],
  }),
  component: SignUpRoute,
});

function SignUpRoute() {
  return (
    <SignUpPage
      signInLink={
        <Link to="/entrar" className="font-bold text-primary underline-offset-4 hover:underline">
          Já tenho uma conta
        </Link>
      }
    />
  );
}
