import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { CandidateSearchPage } from "@/features/candidate-search/candidate-search-page";

export const Route = createFileRoute("/busca-candidato")({
  validateSearch: z.object({ q: z.string().trim().min(2).max(200).optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Buscar candidatos em transição · Offboard" },
      {
        name: "description",
        content:
          "Encontre profissionais em transição de carreira descrevendo o perfil desejado. Apenas candidatos que optaram por participar aparecem na busca.",
      },
      { property: "og:url", content: "https://app.off-board.xyz/busca-candidato" },
      { property: "og:title", content: "Buscar candidatos em transição · Offboard" },
      {
        property: "og:description",
        content:
          "Encontre profissionais em transição de carreira descrevendo o perfil desejado. Apenas candidatos que optaram por participar aparecem na busca.",
      },
      { name: "twitter:title", content: "Buscar candidatos em transição · Offboard" },
      {
        name: "twitter:description",
        content:
          "Encontre profissionais em transição de carreira descrevendo o perfil desejado. Apenas candidatos que optaram por participar aparecem na busca.",
      },
    ],
    links: [{ rel: "canonical", href: "https://app.off-board.xyz/busca-candidato" }],
  }),
  component: CandidateSearchRoute,
});

function CandidateSearchRoute() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();

  return <CandidateSearchPage q={q} onSearch={(next) => void navigate({ search: { q: next } })} />;
}
