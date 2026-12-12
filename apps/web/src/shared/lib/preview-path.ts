export const previewBase = "/demo";

export function inPreview(pathname: string) {
  return pathname === previewBase || pathname.startsWith(`${previewBase}/`);
}

export function outsidePreview(href: string) {
  return /^\/(?![/\\])/.test(href) ? href : "/";
}

export function previewRewrite(options: { active: () => boolean; home: string }) {
  return {
    input({ url }: { url: URL }) {
      if (!inPreview(url.pathname)) return undefined;

      url.pathname = url.pathname.slice(previewBase.length) || options.home;

      return url;
    },
    output({ url }: { url: URL }) {
      if (!options.active()) return undefined;

      url.pathname = `${previewBase}${url.pathname}`;

      return url;
    },
  };
}
