const hostedDomains = ["supabase.co", "supabase.com", "neon.tech"];

function isHosted(hostname: string) {
  return hostedDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

export function connectionOptions(url: string) {
  if (!URL.canParse(url)) return { connectionString: url, ssl: undefined };

  const { hostname, searchParams } = new URL(url);

  if (!isHosted(hostname.toLowerCase().replace(/\.$/, ""))) {
    return { connectionString: url, ssl: undefined };
  }

  return {
    connectionString: url.replace(/([?&])sslmode=[^&]*&?/g, "$1").replace(/[?&]$/, ""),
    ssl: { rejectUnauthorized: searchParams.get("sslmode") !== "no-verify" },
  };
}
