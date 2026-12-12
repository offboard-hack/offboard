import type { ApiClient, Treaty } from "@offboard/api-client";
import { queryOptions } from "@tanstack/react-query";
import { getApiClient } from "@/shared/lib/api-client";

type PublicPages = ReturnType<ApiClient["api"]["public"]["pages"]>;

export type PublicResume = Treaty.Data<PublicPages["get"]>;

export function publicResumeQuery(slug: string, visit?: string) {
  return queryOptions({
    queryKey: ["public-resume", slug],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const result = await getApiClient()
        .api.public.pages({ slug })
        .get({ query: { a: visit }, fetch: { signal } });

      if (result.status === 404) return null;

      if (result.error !== null || result.data === null) {
        throw new Error("Não foi possível abrir esta página. Tente de novo.");
      }

      return result.data;
    },
  });
}

export function publicResumePdfUrl(slug: string) {
  return `/api/public/pages/${encodeURIComponent(slug)}/pdf`;
}
