import { Outlet, redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";
import { isPreview } from "@/shared/lib/preview";
import { outsidePreview } from "@/shared/lib/preview-path";
import stylesUrl from "@/styles.css?url";
import { Document, NotFoundPage } from "../portal";

const previewRoutes = new Set<string>(["/_portal", "/colaborador"]);

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: ({ location, matches }) => {
    if (isPreview() && !matches.some((match) => previewRoutes.has(match.routeId))) {
      throw redirect({ href: outsidePreview(location.href), reloadDocument: true, replace: true });
    }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0" },
      { title: "Offboard" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/offboard-icon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "stylesheet", href: stylesUrl },
    ],
  }),
  shellComponent: Document,
  component: Outlet,
  notFoundComponent: NotFoundPage,
});
