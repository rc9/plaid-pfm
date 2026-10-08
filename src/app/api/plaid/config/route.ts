import { NextRequest, NextResponse } from "next/server";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req?: NextRequest) {
  try {
    await requireAuth(req);
    const summary = plaidService.getPlaidConfigSummary();
    return NextResponse.json(summary);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    return NextResponse.json(
      { error: error?.message || "Failed to load Plaid configuration" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAuth(req);

    const body = await req.json();
    const clientId = (body.clientId || "").trim();
    const secret = (body.secret || "").trim();
    const environment = (body.environment || "sandbox").trim().toLowerCase();
    const skipVerification = Boolean(body.skipVerification);
    const persistToEnv = Boolean(body.persistToLocalEnv);

    if (!clientId) {
      return NextResponse.json(
        { error: "Plaid Client ID is required." },
        { status: 400 }
      );
    }

    if (!secret) {
      return NextResponse.json(
        { error: "Plaid Secret is required." },
        { status: 400 }
      );
    }

    const validEnvs = ["sandbox", "development", "production"];
    if (!validEnvs.includes(environment)) {
      return NextResponse.json(
        { error: `Invalid environment '${environment}'. Must be one of: ${validEnvs.join(", ")}` },
        { status: 400 }
      );
    }

    try {
      const result = await plaidService.configureCredentials({
        clientId,
        secret,
        environment,
        skipVerification,
        persistToLocalEnv: persistToEnv,
      });
      return NextResponse.json(result);
    } catch (verifyErr: any) {
      const plaidErr = verifyErr?.response?.data;
      const msg =
        plaidErr?.error_message ||
        plaidErr?.display_message ||
        verifyErr?.message ||
        "Failed to verify Plaid credentials with Plaid API.";

      return NextResponse.json(
        {
          error: `Plaid verification failed: ${msg}`,
          plaidErrorType: plaidErr?.error_type,
          plaidErrorCode: plaidErr?.error_code,
        },
        { status: 400 }
      );
    }
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Error setting up Plaid:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update Plaid credentials." },
      { status: 500 }
    );
  }
}
