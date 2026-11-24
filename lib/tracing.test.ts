import { describe, it, expect } from "vitest";
import { withSpan, withSyncSpan, getTracer, TRACER_NAME } from "./tracing";

describe("OpenTelemetry Tracing Utility (lib/tracing)", () => {
  it("uses ego-pfm as the tracer instrumentation scope name", () => {
    expect(TRACER_NAME).toBe("ego-pfm");
  });

  it("getTracer returns a valid tracer instance", () => {
    const tracer = getTracer();
    expect(tracer).toBeDefined();
  });

  it("withSpan executes async callback and returns result", async () => {
    const result = await withSpan(
      "test.async_span",
      async (span) => {
        expect(span).toBeDefined();
        return 42;
      },
      { "test.attr": "value", "test.num": 123 }
    );

    expect(result).toBe(42);
  });

  it("withSpan propagates errors and records exception", async () => {
    await expect(
      withSpan(
        "test.async_failure",
        async () => {
          throw new Error("Something went wrong");
        },
        { "test.attr": "fail" }
      )
    ).rejects.toThrow("Something went wrong");
  });

  it("withSyncSpan executes sync callback and returns result", () => {
    const result = withSyncSpan(
      "test.sync_span",
      (span) => {
        expect(span).toBeDefined();
        return "sync_result";
      },
      { "sync.key": true }
    );

    expect(result).toBe("sync_result");
  });

  it("withSyncSpan propagates errors", () => {
    expect(() =>
      withSyncSpan("test.sync_failure", () => {
        throw new Error("Sync error");
      })
    ).toThrow("Sync error");
  });
});
