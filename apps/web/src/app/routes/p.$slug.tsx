import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { PublicResumePage } from "@/features/public-resume/public-resume-page";
import { publicResumeQuery } from "@/features/public-resume/query";

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(40);

export const Route = createFileRoute("/p/$slug")({
  validateSearch: z.object({ a: z.string().min(1).max(64).optional().catch(undefined) }),
  loaderDeps: ({ search }) => ({ visit: search.a }),
  loader: async ({ context, params, deps }) => {
    if (!slug.safeParse(params.slug).success) throw notFound();

    const resume = await context.queryClient.ensureQueryData(
      publicResumeQuery(params.slug, deps.visit),
    );

    if (!resume) throw notFound();

    return { name: resume.name, headline: resume.headline };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.name} · Offboard` : "Currículo · Offboard" },
      ...(loaderData?.headline ? [{ name: "description", content: loaderData.headline }] : []),
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PublicResumeRoute,
});

function PublicResumeRoute() {
  const { slug: pageSlug } = Route.useParams();
  const { a } = Route.useSearch();
  const { data } = useSuspenseQuery(publicResumeQuery(pageSlug, a));

  if (!data) return null;

  return <PublicResumePage slug={pageSlug} resume={data} />;
}
