import { NextResponse } from "next/server";
import { UnauthorizedError } from "./session";

/**
 * Checks whether an error is an UnauthorizedError.
 */
export function isUnauthorizedError(error: unknown): error is UnauthorizedError {
  return (
    error instanceof UnauthorizedError ||
    (error instanceof Error &&
      (error.name === "UnauthorizedError" || error.message.startsWith("Unauthorized")))
  );
}

/**
 * Transforms an unauthorized error (or error message) into a standard 401 NextResponse.
 * Kept in this HTTP adapter layer to preserve separation of concerns between
 * domain authentication logic and HTTP transport details.
 */
export function toUnauthorizedResponse(error?: unknown): NextResponse {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : "Unauthorized: Valid authentication token is required";

  return NextResponse.json({ error: message }, { status: 401 });
}

/**
 * Convenience helper that checks if an error is an UnauthorizedError and transforms it
 * into a 401 NextResponse, or returns null if it is not an authentication error.
 */
export function handleAuthError(error: unknown): NextResponse | null {
  if (isUnauthorizedError(error)) {
    return toUnauthorizedResponse(error);
  }
  return null;
}
