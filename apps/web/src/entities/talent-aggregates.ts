import { queryOptions } from "@tanstack/react-query";
import { getApiClient } from "@/shared/lib/api-client";

async function getTalentAggregates({ signal }: { signal: AbortSignal }) {
  const { data, error } = await getApiClient().api.talent.aggregates.get({
    fetch: { signal },
  });

  if (error) throw new Error("Failed to fetch talent aggregates");

  return data;
}

export const talentAggregatesQuery = queryOptions({
  queryKey: ["talent", "aggregates"],
  queryFn: getTalentAggregates,
  staleTime: 30_000,
});
