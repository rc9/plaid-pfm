import {
  trace,
  Span,
  SpanStatusCode,
  type Attributes,
  type AttributeValue,
} from "@opentelemetry/api";

export const TRACER_NAME = "plaid-pfm";

/**
 * Returns the OpenTelemetry tracer instance for the application.
 */
export function getTracer() {
  return trace.getTracer(TRACER_NAME);
}

export type { Attributes, AttributeValue };

/**
 * Executes an async operation within an active OpenTelemetry span.
 *
 * Automatically:
 * - Creates an active trace span in the OpenTelemetry context.
 * - Sets provided attributes on the span.
 * - Marks the span status as OK upon successful resolution.
 * - Records errors, marks the status as ERROR, and rethrows on failure.
 * - Ends the span in a finally block so leaks never occur.
 */
export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  attributes?: Attributes
): Promise<T> {
  const tracer = getTracer();
  return tracer.startActiveSpan(name, async (span) => {
    if (attributes) {
      span.setAttributes(attributes);
    }

    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error: any) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error?.message || String(error),
      });
      if (error instanceof Error) {
        span.recordException(error);
      } else {
        span.recordException(new Error(String(error)));
      }
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Executes a synchronous operation within an active OpenTelemetry span.
 */
export function withSyncSpan<T>(
  name: string,
  fn: (span: Span) => T,
  attributes?: Attributes
): T {
  const tracer = getTracer();
  return tracer.startActiveSpan(name, (span) => {
    if (attributes) {
      span.setAttributes(attributes);
    }

    try {
      const result = fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error: any) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error?.message || String(error),
      });
      if (error instanceof Error) {
        span.recordException(error);
      } else {
        span.recordException(new Error(String(error)));
      }
      throw error;
    } finally {
      span.end();
    }
  });
}

export { trace, SpanStatusCode };
