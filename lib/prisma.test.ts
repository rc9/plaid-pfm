import { describe, expect, it, vi } from "vitest";
import { parse as parsePgConnectionString } from "pg-connection-string";
import { normalizePostgresUrl } from "./prisma";

describe("normalizePostgresUrl", () => {
  it("adds uselibpqcompat=true when sslmode is require, prefer, or verify-ca", () => {
    for (const mode of ["require", "prefer", "verify-ca"]) {
      const url = `postgresql://postgres:secret@db.example.supabase.co:6543/postgres?sslmode=${mode}`;
      const normalized = normalizePostgresUrl(url, "public");
      const parsed = new URL(normalized);

      expect(parsed.searchParams.get("pgbouncer")).toBe("true");
      expect(parsed.searchParams.get("schema")).toBe("public");
      expect(parsed.searchParams.get("sslmode")).toBe(mode);
      expect(parsed.searchParams.get("uselibpqcompat")).toBe("true");
    }
  });

  it("configures pg-connection-string to accept Supabase cert chain without deprecation warning", () => {
    const warnSpy = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
    try {
      const normalized = normalizePostgresUrl(
        "postgresql://postgres:secret@db.example.supabase.co:6543/postgres?sslmode=require",
        "public"
      );
      const config = parsePgConnectionString(normalized);

      expect(config.ssl).toEqual({ rejectUnauthorized: false });
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("does not add uselibpqcompat=true when sslmode is verify-full or absent", () => {
    const verifyFull = normalizePostgresUrl(
      "postgresql://postgres:secret@db.example.com:5432/postgres?sslmode=verify-full",
      "public"
    );
    expect(new URL(verifyFull).searchParams.has("uselibpqcompat")).toBe(false);

    const local = normalizePostgresUrl(
      "postgresql://postgres:postgres@localhost:5432/plaid_pfm",
      "public"
    );
    expect(new URL(local).searchParams.has("uselibpqcompat")).toBe(false);
    expect(new URL(local).searchParams.has("sslmode")).toBe(false);
  });

  it("respects an explicit uselibpqcompat value if already set", () => {
    const url =
      "postgresql://postgres:secret@db.example.com:5432/postgres?sslmode=require&uselibpqcompat=false";
    const normalized = normalizePostgresUrl(url, "public");
    expect(new URL(normalized).searchParams.get("uselibpqcompat")).toBe("false");
  });
});
