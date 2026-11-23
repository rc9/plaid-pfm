import { registerOTel } from "@vercel/otel";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { PrismaInstrumentation } = await import("@prisma/instrumentation");

    registerOTel({
      serviceName: process.env.OTEL_SERVICE_NAME || "plaid-pfm",
      instrumentations: [new PrismaInstrumentation()],
    });
  } else {
    registerOTel({
      serviceName: process.env.OTEL_SERVICE_NAME || "plaid-pfm",
    });
  }
}
