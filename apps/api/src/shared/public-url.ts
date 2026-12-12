const blockedSuffixes = [".localhost", ".local", ".internal"];
const ipv4Literal = /^\d+\.\d+\.\d+\.\d+$/;

const isPublicHostname = (hostname: string) => {
  const host = hostname.replace(/\.$/, "");

  return (
    host.includes(".") &&
    !hostname.includes("..") &&
    !host.startsWith("[") &&
    !ipv4Literal.test(host) &&
    !blockedSuffixes.some((suffix) => host.endsWith(suffix))
  );
};

export type ParseOutboundUrl = (raw: string) => URL | "invalid_url";

export const parseAnyUrl: ParseOutboundUrl = (raw) =>
  URL.canParse(raw) ? new URL(raw) : "invalid_url";

export const parsePublicUrl: ParseOutboundUrl = (raw) => {
  const invalid = "invalid_url" as const;

  if (!URL.canParse(raw)) return invalid;

  const url = new URL(raw);

  const allowed =
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    isPublicHostname(url.hostname);

  return allowed ? url : invalid;
};
