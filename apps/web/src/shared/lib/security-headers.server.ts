const securityHeaders = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Strict-Transport-Security", "max-age=31536000"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
] as const;

export function withSecurityHeaders(response: Response) {
  const secured = new Response(response.body, response);

  for (const [name, value] of securityHeaders) secured.headers.set(name, value);

  return secured;
}
