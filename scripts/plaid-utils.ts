import {
  fetchPlaidAccounts,
  getPlaidItem,
  removePlaidItem,
} from "../lib/plaid";

export interface PlaidScriptApi {
  getPlaidItem: typeof getPlaidItem;
  removePlaidItem: typeof removePlaidItem;
  fetchPlaidAccounts: typeof fetchPlaidAccounts;
}

export const defaultPlaidScriptApi: PlaidScriptApi = {
  getPlaidItem,
  removePlaidItem,
  fetchPlaidAccounts,
};

export interface PlaidLinkDbRecord {
  id: string;
  accessToken: string;
  itemId: string;
  institutionId: string | null;
  institutionName: string | null;
  syncCursor: string | null;
  status: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  user?: {
    id: string;
    email: string;
    name: string | null;
  } | null;
  accounts?: Array<{
    id: string;
    plaidAccountId: string;
    name: string;
    mask: string | null;
    type: string;
    subtype: string | null;
    currentBalance: number;
  }>;
}

export interface PlaidScriptDb {
  plaidLink: {
    findMany: (args: any) => Promise<PlaidLinkDbRecord[]>;
    findFirst: (args: any) => Promise<PlaidLinkDbRecord | null>;
    delete: (args: any) => Promise<any>;
  };
  account: {
    deleteMany: (args: any) => Promise<{ count: number }>;
  };
}

export interface PlaidErrorDetails {
  statusCode?: number;
  errorType?: string;
  errorCode?: string;
  errorMessage: string;
  requestId?: string;
}

export interface ListedAccountInfo {
  accountId: string;
  name: string;
  mask: string | null;
  type: string;
  subtype: string | null;
  currentBalance: number | null;
  isoCurrencyCode: string | null;
}

export interface ListedPlaidLink {
  source: "database" | "access_token" | "demo";
  linkId: string | null;
  itemId: string | null;
  userId: string | null;
  userEmail: string | null;
  dbStatus: string | null;
  institutionId: string | null;
  institutionName: string | null;
  maskedAccessToken: string;
  createdAt: string | null;
  updatedAt: string | null;
  plaid: {
    status: "ok" | "error" | "skipped_demo";
    itemId?: string;
    institutionId?: string | null;
    institutionName?: string | null;
    products?: string[];
    billedProducts?: string[];
    availableProducts?: string[];
    webhook?: string | null;
    consentExpirationTime?: string | null;
    updateType?: string;
    lastSuccessfulUpdate?: string | null;
    itemError?: PlaidErrorDetails | null;
    requestId?: string;
    apiError?: PlaidErrorDetails;
  };
  accounts: ListedAccountInfo[];
  dbAccountsCount: number;
}

export interface RemoveItemResult {
  itemId: string | null;
  linkId: string | null;
  institutionName: string | null;
  maskedAccessToken: string;
  dryRun: boolean;
  plaidRemoved: boolean;
  plaidRequestId?: string;
  plaidSkippedReason?: string;
  plaidError?: PlaidErrorDetails;
  dbRemoved: boolean;
  dbDeletedAccountsCount: number;
}

export interface ParsedCliArgs {
  flags: Set<string>;
  options: Record<string, string[]>;
  positionals: string[];
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const flags = new Set<string>();
  const options: Record<string, string[]> = {};
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }

    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx !== -1) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        options[key] = options[key] || [];
        options[key].push(val);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          options[key] = options[key] || [];
          options[key].push(next);
          i++;
        } else {
          flags.add(key);
        }
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      for (const ch of arg.slice(1)) {
        flags.add(ch);
      }
    } else {
      positionals.push(arg);
    }
  }

  return { flags, options, positionals };
}

export function getOption(parsed: ParsedCliArgs, key: string): string | undefined {
  const vals = parsed.options[key];
  return vals && vals.length > 0 ? vals[vals.length - 1] : undefined;
}

export function hasFlag(parsed: ParsedCliArgs, ...names: string[]): boolean {
  return names.some((name) => parsed.flags.has(name));
}

export function maskAccessToken(token: string): string {
  if (!token) return "";
  if (token === "access-demo-token") return token;
  if (token.length <= 10) return "****";
  const prefixLen = Math.min(15, token.length - 4);
  return `${token.slice(0, prefixLen)}****${token.slice(-4)}`;
}

export function extractPlaidError(err: unknown): PlaidErrorDetails {
  const anyErr = err as any;
  const body = anyErr?.body && typeof anyErr.body === "object" ? anyErr.body : undefined;
  const errorMessage =
    body?.error_message ||
    body?.display_message ||
    anyErr?.message ||
    String(err || "Unknown Plaid error");

  return {
    statusCode: typeof anyErr?.statusCode === "number" ? anyErr.statusCode : undefined,
    errorType: typeof body?.error_type === "string" ? body.error_type : undefined,
    errorCode: typeof body?.error_code === "string" ? body.error_code : undefined,
    errorMessage,
    requestId:
      typeof body?.request_id === "string"
        ? body.request_id
        : typeof anyErr?.requestId === "string"
        ? anyErr.requestId
        : undefined,
  };
}

function mapPlaidAccounts(accounts: any[] | undefined): ListedAccountInfo[] {
  if (!Array.isArray(accounts)) return [];
  return accounts.map((a) => ({
    accountId: String(a.account_id),
    name: String(a.name || a.official_name || "Account"),
    mask: a.mask ?? null,
    type: String(a.type || ""),
    subtype: a.subtype ?? null,
    currentBalance: typeof a.balances?.current === "number" ? a.balances.current : null,
    isoCurrencyCode: a.balances?.iso_currency_code ?? null,
  }));
}

function mapDbAccounts(accounts: PlaidLinkDbRecord["accounts"]): ListedAccountInfo[] {
  if (!Array.isArray(accounts)) return [];
  return accounts.map((a) => ({
    accountId: a.plaidAccountId || a.id,
    name: a.name,
    mask: a.mask ?? null,
    type: a.type,
    subtype: a.subtype ?? null,
    currentBalance: typeof a.currentBalance === "number" ? a.currentBalance : null,
    isoCurrencyCode: "USD",
  }));
}

async function inspectAccessTokenWithPlaid(
  accessToken: string,
  plaidApi: PlaidScriptApi,
  dbRecord?: PlaidLinkDbRecord
): Promise<ListedPlaidLink> {
  const base: Omit<ListedPlaidLink, "plaid" | "accounts"> = {
    source: dbRecord ? (accessToken === "access-demo-token" ? "demo" : "database") : "access_token",
    linkId: dbRecord?.id ?? null,
    itemId: dbRecord?.itemId ?? null,
    userId: dbRecord?.userId ?? null,
    userEmail: dbRecord?.user?.email ?? null,
    dbStatus: dbRecord?.status ?? null,
    institutionId: dbRecord?.institutionId ?? null,
    institutionName: dbRecord?.institutionName ?? null,
    maskedAccessToken: maskAccessToken(accessToken),
    createdAt: dbRecord?.createdAt ? dbRecord.createdAt.toISOString() : null,
    updatedAt: dbRecord?.updatedAt ? dbRecord.updatedAt.toISOString() : null,
    dbAccountsCount: dbRecord?.accounts?.length ?? 0,
  };

  if (accessToken === "access-demo-token") {
    return {
      ...base,
      plaid: { status: "skipped_demo" },
      accounts: mapDbAccounts(dbRecord?.accounts),
    };
  }

  try {
    const itemResp = await plaidApi.getPlaidItem(accessToken);
    const item = itemResp.item;
    const itemError = item.error ? extractPlaidError({ body: item.error }) : null;

    let liveAccounts: ListedAccountInfo[] = [];
    try {
      const accountsResp = await plaidApi.fetchPlaidAccounts(accessToken);
      liveAccounts = mapPlaidAccounts(accountsResp.accounts);
    } catch {
      liveAccounts = mapDbAccounts(dbRecord?.accounts);
    }

    return {
      ...base,
      itemId: base.itemId ?? item.item_id,
      institutionId: item.institution_id ?? base.institutionId,
      institutionName: item.institution_name ?? base.institutionName,
      plaid: {
        status: "ok",
        itemId: item.item_id,
        institutionId: item.institution_id ?? null,
        institutionName: item.institution_name ?? null,
        products: Array.isArray(item.products) ? item.products.map(String) : [],
        billedProducts: Array.isArray(item.billed_products) ? item.billed_products.map(String) : [],
        availableProducts: Array.isArray(item.available_products) ? item.available_products.map(String) : [],
        webhook: item.webhook ?? null,
        consentExpirationTime: item.consent_expiration_time ?? null,
        updateType: item.update_type,
        lastSuccessfulUpdate:
          itemResp.status?.transactions?.last_successful_update ?? null,
        itemError,
        requestId: itemResp.request_id,
      },
      accounts: liveAccounts,
    };
  } catch (err) {
    return {
      ...base,
      plaid: {
        status: "error",
        apiError: extractPlaidError(err),
      },
      accounts: mapDbAccounts(dbRecord?.accounts),
    };
  }
}

export async function listLinksWithPlaidStatus(params: {
  prisma?: PlaidScriptDb;
  plaidApi?: PlaidScriptApi;
  userId?: string;
  email?: string;
  accessTokens?: string[];
}): Promise<ListedPlaidLink[]> {
  const plaidApi = params.plaidApi ?? defaultPlaidScriptApi;

  if (params.accessTokens && params.accessTokens.length > 0) {
    const results: ListedPlaidLink[] = [];
    for (const token of params.accessTokens) {
      const dbRecord = params.prisma
        ? (await params.prisma.plaidLink.findFirst({
            where: { accessToken: token },
            include: {
              user: { select: { id: true, email: true, name: true } },
              accounts: {
                select: {
                  id: true,
                  plaidAccountId: true,
                  name: true,
                  mask: true,
                  type: true,
                  subtype: true,
                  currentBalance: true,
                },
              },
            },
          })) ?? undefined
        : undefined;
      results.push(await inspectAccessTokenWithPlaid(token, plaidApi, dbRecord));
    }
    return results;
  }

  if (!params.prisma) {
    throw new Error("Database client is required when --access-token is not specified.");
  }

  const where: any = {};
  if (params.userId) where.userId = params.userId;
  if (params.email) where.user = { email: params.email };

  const links = await params.prisma.plaidLink.findMany({
    where,
    include: {
      user: { select: { id: true, email: true, name: true } },
      accounts: {
        select: {
          id: true,
          plaidAccountId: true,
          name: true,
          mask: true,
          type: true,
          subtype: true,
          currentBalance: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const results: ListedPlaidLink[] = [];
  for (const link of links) {
    results.push(await inspectAccessTokenWithPlaid(link.accessToken, plaidApi, link));
  }
  return results;
}

export interface RemovePlaidTargetParams {
  prisma?: PlaidScriptDb;
  plaidApi?: PlaidScriptApi;
  itemId?: string;
  linkId?: string;
  accessToken?: string;
  userId?: string;
  plaidOnly?: boolean;
  dbOnly?: boolean;
  force?: boolean;
  dryRun?: boolean;
}

export async function removePlaidTarget(
  params: RemovePlaidTargetParams
): Promise<RemoveItemResult> {
  const plaidApi = params.plaidApi ?? defaultPlaidScriptApi;

  if (!params.itemId && !params.linkId && !params.accessToken) {
    throw new Error("Must specify --item-id, --link-id, or --access-token.");
  }

  if (params.plaidOnly && params.dbOnly) {
    throw new Error("Cannot pass both --plaid-only and --db-only.");
  }

  let dbRecord: PlaidLinkDbRecord | null = null;
  if (params.prisma) {
    const orClauses: any[] = [];
    if (params.itemId) {
      orClauses.push({ itemId: params.itemId }, { id: params.itemId });
    }
    if (params.linkId) {
      orClauses.push({ id: params.linkId }, { itemId: params.linkId });
    }
    if (params.accessToken) {
      orClauses.push({ accessToken: params.accessToken });
    }

    dbRecord = await params.prisma.plaidLink.findFirst({
      where: {
        ...(params.userId ? { userId: params.userId } : {}),
        OR: orClauses,
      },
    });
  }

  const resolvedToken = params.accessToken || dbRecord?.accessToken;
  if (!resolvedToken && !params.dbOnly) {
    throw new Error(
      `No PlaidLink found in database for ${params.itemId || params.linkId}. Pass --access-token if removing an item not stored in the database.`
    );
  }

  if (!dbRecord && params.dbOnly) {
    throw new Error(
      `No PlaidLink found in database for ${params.itemId || params.linkId || "given target"}.`
    );
  }

  const result: RemoveItemResult = {
    itemId: dbRecord?.itemId ?? params.itemId ?? null,
    linkId: dbRecord?.id ?? params.linkId ?? null,
    institutionName: dbRecord?.institutionName ?? null,
    maskedAccessToken: resolvedToken ? maskAccessToken(resolvedToken) : "",
    dryRun: Boolean(params.dryRun),
    plaidRemoved: false,
    dbRemoved: false,
    dbDeletedAccountsCount: 0,
  };

  if (params.dryRun) {
    return result;
  }

  if (!params.dbOnly && resolvedToken) {
    if (resolvedToken === "access-demo-token") {
      if (!params.force) {
        throw new Error(
          "Target link uses the local demo token ('access-demo-token'). Use --db-only or --force to remove the demo link from the database."
        );
      }
      result.plaidSkippedReason = "demo_token";
    } else {
      try {
        const resp = await plaidApi.removePlaidItem(resolvedToken);
        result.plaidRemoved = true;
        result.plaidRequestId = resp.request_id;
      } catch (err) {
        const details = extractPlaidError(err);
        const alreadyGone =
          details.errorCode === "ITEM_NOT_FOUND" ||
          details.errorCode === "INVALID_ACCESS_TOKEN";
        if (params.force && alreadyGone) {
          result.plaidError = details;
          result.plaidSkippedReason = details.errorCode;
        } else {
          throw err;
        }
      }
    }
  }

  if (!params.plaidOnly && params.prisma && dbRecord) {
    const deletedAccounts = await params.prisma.account.deleteMany({
      where: {
        itemId: { in: [dbRecord.id, dbRecord.itemId] },
        userId: dbRecord.userId,
      },
    });
    await params.prisma.plaidLink.delete({
      where: { id: dbRecord.id },
    });
    result.dbRemoved = true;
    result.dbDeletedAccountsCount = deletedAccounts.count;
  }

  return result;
}
