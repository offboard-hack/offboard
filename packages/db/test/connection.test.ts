import { describe, expect, it } from "vitest";
import { connectionOptions } from "../src/connection.ts";

describe("connectionOptions", () => {
  it("verifies certificates for hosted Supabase and Neon hosts and drops sslmode from the URL", () => {
    expect(
      connectionOptions(
        "postgres://u:p@db.ref.supabase.co:5432/db?sslmode=require&application_name=x",
      ),
    ).toEqual({
      connectionString: "postgres://u:p@db.ref.supabase.co:5432/db?application_name=x",
      ssl: { rejectUnauthorized: true },
    });

    expect(
      connectionOptions("postgres://u:p@ep-cool-name.sa-east-1.aws.neon.tech/db?sslmode=require"),
    ).toEqual({
      connectionString: "postgres://u:p@ep-cool-name.sa-east-1.aws.neon.tech/db",
      ssl: { rejectUnauthorized: true },
    });

    for (const url of [
      "postgres://postgres.ref:pw@aws-0-sa-east-1.pooler.supabase.com:6543/postgres",
      "postgres://u:p@DB.Ref.Supabase.CO./db",
      "postgres://u:p@neon.tech/db",
    ]) {
      expect(connectionOptions(url)).toEqual({
        connectionString: url,
        ssl: { rejectUnauthorized: true },
      });
    }
  });

  it("keeps TLS on for hosted providers even when the URL asks to disable it", () => {
    expect(connectionOptions("postgres://u:p@db.ref.supabase.co/db?sslmode=disable")).toEqual({
      connectionString: "postgres://u:p@db.ref.supabase.co/db",
      ssl: { rejectUnauthorized: true },
    });
  });

  it("skips certificate verification only when the URL says sslmode=no-verify", () => {
    expect(connectionOptions("postgres://u:p@db.ref.supabase.co/db?sslmode=no-verify")).toEqual({
      connectionString: "postgres://u:p@db.ref.supabase.co/db",
      ssl: { rejectUnauthorized: false },
    });

    expect(
      connectionOptions("postgres://u:p@ep-x.neon.tech/db?application_name=x&sslmode=no-verify"),
    ).toEqual({
      connectionString: "postgres://u:p@ep-x.neon.tech/db?application_name=x",
      ssl: { rejectUnauthorized: false },
    });
  });

  it("leaves every other host untouched, even when the URL mentions a provider elsewhere", () => {
    for (const url of [
      "postgres://u:p@localhost:5432/db?sslmode=disable",
      "postgresql://user:pass@0123abcd.hyperdrive.local:5432/neondb?sslmode=disable",
      "postgres://supabase:neon@db.internal:5432/neon?sslmode=no-verify",
      "postgres://u:p@notsupabase.co/db?sslmode=require",
      "postgres://u:p@supabase.co.example.com/db",
    ]) {
      expect(connectionOptions(url)).toEqual({ connectionString: url, ssl: undefined });
    }
  });

  it("passes connection strings that are not URLs through unchanged", () => {
    for (const url of ["", "/var/run/postgresql db"]) {
      expect(connectionOptions(url)).toEqual({ connectionString: url, ssl: undefined });
    }
  });
});
