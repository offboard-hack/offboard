import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { RouteError } from "./portal";
import { isPreview } from "@/shared/lib/preview";
import { previewRewrite } from "@/shared/lib/preview-path";
import { createPortalQueryClient } from "./query-client";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = createPortalQueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultErrorComponent: RouteError,
    defaultPendingMs: 300,
    defaultPendingMinMs: 200,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    rewrite: previewRewrite({ active: isPreview, home: "/desligamentos" }),
  });

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
