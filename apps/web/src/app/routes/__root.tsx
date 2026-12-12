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
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:site_name", content: "Offboard" },
      { property: "og:image", content: "https://app.off-board.xyz/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/png" },
      {
        property: "og:image:alt",
        content: "Offboard — Plataforma de RH para desligamentos e transição de carreira",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://app.off-board.xyz/og-image.png" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/offboard-icon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "alternate", type: "text/markdown", title: "llms.txt", href: "/llms.txt" },
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: "/fonts/nunito-sans.woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: stylesUrl },
    ],
  }),
  shellComponent: Document,
  component: Outlet,
  notFoundComponent: NotFoundPage,
});
