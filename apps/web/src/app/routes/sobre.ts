import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/sobre")({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(null, {
          status: 308,
          headers: { Location: `/about${new URL(request.url).search}` },
        }),
    },
  },
});
