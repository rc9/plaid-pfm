import { NextRequest, NextResponse } from "next/server";
import {
  getPlaidConfig,
  setPlaidRuntimeCredentials,
  persistPlaidEnv,
  verifyPlaidCredentials,
} from "@/lib/plaid";

export async function GET() {
  try {
    const config = getPlaidConfig();
    const hasClientId = Boolean(config.clientId && config.clientId.trim());
    const hasSecret = Boolean(config.secret && config.secret.trim());
    const isConfigured = hasClientId && hasSecret;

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
      isConfigured,
      clientId: config.clientId || "",
      maskedClientId,
      environment: config.env || "sandbox",
      hasSecret,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load Plaid configuration" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const clientId = (body.clientId || "").trim();
    const secret = (body.secret || "").trim();
    const environment = (body.environment || "sandbox").trim().toLowerCase();
    const skipVerification = Boolean(body.skipVerification);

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

    // Verify credentials against Plaid API before persisting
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

    // Update in-memory runtime credentials
    setPlaidRuntimeCredentials(clientId, secret, environment);

    // Persist to .env.local
    try {
      persistPlaidEnv(clientId, secret, environment);
    } catch (persistErr) {
      console.warn("Could not write to .env.local file:", persistErr);
    }

    return NextResponse.json({
      success: true,
      isConfigured: true,
      environment,
      message: "Plaid credentials configured and verified successfully!",
    });
  } catch (error: any) {
    console.error("Error setting up Plaid:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update Plaid credentials." },
      { status: 500 }
    );
  }
}
