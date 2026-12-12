import { getRequest } from "@tanstack/react-start/server";

export function requestPath() {
  return new URL(getRequest().url).pathname;
}
