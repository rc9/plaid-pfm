import { describe, it, expect, afterEach } from "vitest";
import {
  hashPassword,
  verifyPassword,
  isEmailPasswordAuthEnabled,
  normalizeEmail,
  isValidEmail,
  validatePasswordStrength,
} from "./password";

describe("Password auth helpers", () => {
  const originalEnv = process.env.EMAIL_PASSWORD_AUTH_ENABLED;

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.EMAIL_PASSWORD_AUTH_ENABLED = originalEnv;
    } else {
      delete process.env.EMAIL_PASSWORD_AUTH_ENABLED;
    }
  });

  it("enables email/password auth by default when env var is unset or empty", () => {
    delete process.env.EMAIL_PASSWORD_AUTH_ENABLED;
    expect(isEmailPasswordAuthEnabled()).toBe(true);

    process.env.EMAIL_PASSWORD_AUTH_ENABLED = "   ";
    expect(isEmailPasswordAuthEnabled()).toBe(true);
  });

  it("toggles email/password auth via EMAIL_PASSWORD_AUTH_ENABLED", () => {
    for (const disabled of ["false", "FALSE", "0", "no", "off"]) {
      process.env.EMAIL_PASSWORD_AUTH_ENABLED = disabled;
      expect(isEmailPasswordAuthEnabled()).toBe(false);
    }

    for (const enabled of ["true", "TRUE", "1", "yes", "on"]) {
      process.env.EMAIL_PASSWORD_AUTH_ENABLED = enabled;
      expect(isEmailPasswordAuthEnabled()).toBe(true);
    }
  });

  it("salts and hashes passwords uniquely and verifies matching passwords", async () => {
    const first = await hashPassword("correct-horse-battery");
    const second = await hashPassword("correct-horse-battery");

    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(first.hash).not.toContain("correct-horse-battery");

    expect(await verifyPassword("correct-horse-battery", first.hash, first.salt)).toBe(true);
    expect(await verifyPassword("correct-horse-battery", second.hash, second.salt)).toBe(true);
    expect(await verifyPassword("wrong-password", first.hash, first.salt)).toBe(false);
    expect(await verifyPassword("correct-horse-battery", first.hash, second.salt)).toBe(false);
    expect(await verifyPassword("", first.hash, first.salt)).toBe(false);
  });

  it("normalizes and validates emails and password strength", () => {
    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(isValidEmail("alice@example.com")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidEmail("")).toBe(false);

    expect(validatePasswordStrength("short")).toContain("at least 8");
    expect(validatePasswordStrength("valid-password-123")).toBeNull();
  });
});
