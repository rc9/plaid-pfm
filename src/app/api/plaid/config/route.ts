import { NextRequest, NextResponse } from "next/server";
import {
  getPlaidConfig,
  isServerPlaidConfigured,
  verifyPlaidCredentials,
  persistPlaidEnv,
  setPlaidRuntimeCredentials,
} from "@/lib/plaid";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req?: NextRequest) {
  try {
    await requireAuth(req);

    const isServerConfigured = isServerPlaidConfigured();
    const config = getPlaidConfig();
    const hasSecret = Boolean(config.secret && config.secret.trim());

    // Mask client ID for UI display (e.g. 6ab4...8077)
    let maskedClientId = "";
    if (config.clientId) {
      if (config.clientId.length > 8) {
        maskedClientId = `${config.clientId.slice(0, 4)}...${config.clientId.slice(-4)}`;
      } else {
        maskedClientId = config.clientId;
      }
    }

    return NextResponse.json({
      serverConfigured: isServerConfigured,
      clientId: isServerConfigured ? config.clientId : "",
      maskedClientId: isServerConfigured ? maskedClientId : "",
      environment: config.env || "sandbox",
      hasSecret,
    });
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

    // Verify credentials against Plaid API statelessly
    if (!skipVerification) {
      try {
        await verifyPlaidCredentials(clientId, secret, environment);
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
    }

    // Only persist to .env.local if explicitly requested (e.g. local dev server setting up environment)
    if (persistToEnv) {
      try {
        setPlaidRuntimeCredentials(clientId, secret, environment);
        persistPlaidEnv(clientId, secret, environment);
      } catch (persistErr) {
        console.warn("Could not write to .env.local file:", persistErr);
      }
    }

    return NextResponse.json({
      success: true,
      isConfigured: true,
      environment,
      message: "Plaid credentials verified successfully!",
    });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Error setting up Plaid:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update Plaid credentials." },
      { status: 500 }
    );
  }
}
