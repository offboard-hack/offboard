import { expect, it } from "vitest";
import { withSecurityHeaders } from "./security-headers.server";

it("adds the security headers and keeps the response as it was", async () => {
  const headers = new Headers({
    "content-type": "text/html",
    "cache-control": "private, no-store",
  });

  headers.append("set-cookie", "session=a; Path=/; HttpOnly");
  headers.append("set-cookie", "session_data=b; Path=/; HttpOnly");

  const secured = withSecurityHeaders(new Response("<p>oi</p>", { status: 404, headers }));

  expect(secured.status).toBe(404);
  expect(await secured.text()).toBe("<p>oi</p>");
  expect(secured.headers.get("content-type")).toBe("text/html");
  expect(secured.headers.get("cache-control")).toBe("private, no-store");
  expect(secured.headers.getSetCookie()).toEqual([
    "session=a; Path=/; HttpOnly",
    "session_data=b; Path=/; HttpOnly",
  ]);
  expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
  expect(secured.headers.get("x-frame-options")).toBe("DENY");
  expect(secured.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  expect(secured.headers.get("strict-transport-security")).toBe("max-age=31536000");
  expect(secured.headers.get("permissions-policy")).toBe(
    "camera=(), microphone=(), geolocation=()",
  );
  expect(secured.headers.get("content-security-policy")).toBe(
    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  );
});

it("secures responses whose headers cannot be changed and responses without a body", () => {
  const redirect = withSecurityHeaders(Response.redirect("https://app.off-board.xyz/entrar", 302));

  expect(redirect.status).toBe(302);
  expect(redirect.headers.get("location")).toBe("https://app.off-board.xyz/entrar");
  expect(redirect.headers.get("x-frame-options")).toBe("DENY");

  const empty = withSecurityHeaders(new Response(null, { status: 204 }));

  expect(empty.status).toBe(204);
  expect(empty.body).toBeNull();
  expect(empty.headers.get("x-content-type-options")).toBe("nosniff");
});
