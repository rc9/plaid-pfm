import { describe, it, expect } from "vitest";
import {
  ValidationError,
  NotFoundError,
  isValidationError,
  isNotFoundError,
} from "./errors";

describe("lib/errors - ValidationError", () => {
  it("creates ValidationError instance with code 400", () => {
    const err = new ValidationError("Invalid due date");
    expect(err instanceof Error).toBe(true);
    expect(err instanceof ValidationError).toBe(true);
    expect(err.name).toBe("ValidationError");
    expect(err.statusCode).toBe(400);
    expect(err.message).toBe("Invalid due date");
  });
});

describe("lib/errors - NotFoundError", () => {
  it("creates NotFoundError instance with code 404", () => {
    const err = new NotFoundError("Bill not found");
    expect(err instanceof Error).toBe(true);
    expect(err instanceof NotFoundError).toBe(true);
    expect(err.name).toBe("NotFoundError");
    expect(err.statusCode).toBe(404);
    expect(err.message).toBe("Bill not found");
  });
});

describe("lib/errors - isValidationError type guard", () => {
  it("identifies direct and named ValidationErrors", () => {
    const direct = new ValidationError("bad input");
    expect(isValidationError(direct)).toBe(true);

    const named = new Error("bad input");
    named.name = "ValidationError";
    expect(isValidationError(named)).toBe(true);

    expect(isValidationError(new Error("generic error"))).toBe(false);
    expect(isValidationError(new NotFoundError("not found"))).toBe(false);
    expect(isValidationError(null)).toBe(false);
    expect(isValidationError(undefined)).toBe(false);
    expect(isValidationError("string error")).toBe(false);
  });
});

describe("lib/errors - isNotFoundError type guard", () => {
  it("identifies direct and named NotFoundErrors", () => {
    const direct = new NotFoundError("missing resource");
    expect(isNotFoundError(direct)).toBe(true);

    const named = new Error("missing resource");
    named.name = "NotFoundError";
    expect(isNotFoundError(named)).toBe(true);

    expect(isNotFoundError(new Error("generic error"))).toBe(false);
    expect(isNotFoundError(new ValidationError("bad input"))).toBe(false);
    expect(isNotFoundError(null)).toBe(false);
    expect(isNotFoundError(undefined)).toBe(false);
    expect(isNotFoundError({ message: "not found" })).toBe(false);
  });
});
