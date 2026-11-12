import test from "node:test";
import assert from "node:assert/strict";
import {
  ValidationError,
  NotFoundError,
  isValidationError,
  isNotFoundError,
} from "./errors";

test("lib/errors - ValidationError", () => {
  const err = new ValidationError("Invalid due date");
  assert.ok(err instanceof Error);
  assert.ok(err instanceof ValidationError);
  assert.equal(err.name, "ValidationError");
  assert.equal(err.statusCode, 400);
  assert.equal(err.message, "Invalid due date");
});

test("lib/errors - NotFoundError", () => {
  const err = new NotFoundError("Bill not found");
  assert.ok(err instanceof Error);
  assert.ok(err instanceof NotFoundError);
  assert.equal(err.name, "NotFoundError");
  assert.equal(err.statusCode, 404);
  assert.equal(err.message, "Bill not found");
});

test("lib/errors - isValidationError type guard", () => {
  const direct = new ValidationError("bad input");
  assert.equal(isValidationError(direct), true);

  const named = new Error("bad input");
  named.name = "ValidationError";
  assert.equal(isValidationError(named), true);

  assert.equal(isValidationError(new Error("generic error")), false);
  assert.equal(isValidationError(new NotFoundError("not found")), false);
  assert.equal(isValidationError(null), false);
  assert.equal(isValidationError(undefined), false);
  assert.equal(isValidationError("string error"), false);
});

test("lib/errors - isNotFoundError type guard", () => {
  const direct = new NotFoundError("missing resource");
  assert.equal(isNotFoundError(direct), true);

  const named = new Error("missing resource");
  named.name = "NotFoundError";
  assert.equal(isNotFoundError(named), true);

  assert.equal(isNotFoundError(new Error("generic error")), false);
  assert.equal(isNotFoundError(new ValidationError("bad input")), false);
  assert.equal(isNotFoundError(null), false);
  assert.equal(isNotFoundError(undefined), false);
  assert.equal(isNotFoundError({ message: "not found" }), false);
});
