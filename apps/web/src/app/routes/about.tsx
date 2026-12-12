import { createFileRoute } from "@tanstack/react-router";
import aboutHtml from "@/features/landing/sobre/index.html?raw";

const page = aboutHtml.replaceAll(/(href="|`)https:\/\/app\.off-board\.xyz\//g, "$1/");

export const Route = createFileRoute("/about")({
  server: {
    handlers: {
      GET: () => new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    },
  },
});
