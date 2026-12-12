import { previewHeader } from "@offboard/access";
import { createApiClient } from "@offboard/api-client";
import { createIsomorphicFn } from "@tanstack/react-start";
import { createServerApiClient } from "./api-client.server";
import { isPreview, reportPreviewRefusal } from "./preview";

export const getApiClient = createIsomorphicFn()
  .server(createServerApiClient)
  .client(() => {
    const preview = isPreview();

    return createApiClient(window.location.origin, {
      parseDate: false,
      headers: preview ? { [previewHeader]: "1" } : undefined,
      onResponse: preview ? reportPreviewRefusal : undefined,
      fetch: {
        cache: "no-store",
        redirect: "error",
        credentials: preview ? "omit" : undefined,
      },
    });
  });
