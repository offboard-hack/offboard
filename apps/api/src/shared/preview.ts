import { previewHeader, previewQuery } from "@offboard/access";

export const previewRefusal = { error: "Indisponível na demonstração", code: "demo" };

export function previewOf(request: Request) {
  const marked =
    request.headers.get(previewHeader) === "1" ||
    new URL(request.url).searchParams.get(previewQuery) === "1";

  if (!marked) return undefined;

  return request.method === "GET" || request.method === "HEAD" ? "read" : "write";
}
