import { describe, it, expect, vi } from "vitest";
import {
  extractPlaidError,
  getOption,
  hasFlag,
  listLinksWithPlaidStatus,
  maskAccessToken,
  parseCliArgs,
  PlaidLinkDbRecord,
  PlaidScriptApi,
  PlaidScriptDb,
  removePlaidTarget,
} from "./plaid-utils";

function makeDbRecord(overrides: Partial<PlaidLinkDbRecord> = {}): PlaidLinkDbRecord {
  return {
    id: "item_plaid_123",
    accessToken: "access-sandbox-1234567890-abcd",
    itemId: "plaid_123",
    institutionId: "ins_109508",
    institutionName: "First Platypus Bank",
    syncCursor: null,
    status: "good",
    userId: "user_1",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-02T00:00:00Z"),
    user: { id: "user_1", email: "user@example.com", name: "Test User" },
    accounts: [
      {
        id: "acc_1",
        plaidAccountId: "plaid_acc_1",
        name: "Plaid Checking",
        mask: "0000",
        type: "depository",
        subtype: "checking",
        currentBalance: 1200,
      },
    ],
    ...overrides,
  };
}

function makeMockDb(records: PlaidLinkDbRecord[]): PlaidScriptDb {
  const store = [...records];
  return {
    plaidLink: {
      findMany: vi.fn().mockImplementation(async () => [...store]),
      findFirst: vi.fn().mockImplementation(async (args: any) => {
        const orList: any[] = args?.where?.OR || [];
        return (
          store.find((r) => {
            if (args?.where?.userId && r.userId !== args.where.userId) return false;
            if (args?.where?.accessToken && r.accessToken !== args.where.accessToken) return false;
            if (orList.length === 0) return true;
            return orList.some(
              (cond) =>
                (cond.id && r.id === cond.id) ||
                (cond.itemId && r.itemId === cond.itemId) ||
                (cond.accessToken && r.accessToken === cond.accessToken)
            );
          }) || null
        );
      }),
      delete: vi.fn().mockImplementation(async (args: any) => {
        const idx = store.findIndex((r) => r.id === args?.where?.id);
        if (idx !== -1) store.splice(idx, 1);
      }),
    },
    account: {
      deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  };
}

describe("plaid script helpers", () => {
  it("parses CLI flags, options, and positionals", () => {
    const parsed = parseCliArgs([
      "item_abc",
      "--user-id",
      "u1",
      "--access-token=tok1",
      "--access-token",
      "tok2",
      "-yh",
      "--dry-run",
    ]);

    expect(parsed.positionals).toEqual(["item_abc"]);
    expect(getOption(parsed, "user-id")).toBe("u1");
    expect(parsed.options["access-token"]).toEqual(["tok1", "tok2"]);
    expect(hasFlag(parsed, "y", "yes")).toBe(true);
    expect(hasFlag(parsed, "h", "help")).toBe(true);
    expect(hasFlag(parsed, "dry-run")).toBe(true);
    expect(hasFlag(parsed, "json")).toBe(false);
  });

  it("masks access tokens without revealing the secret body", () => {
    expect(maskAccessToken("access-demo-token")).toBe("access-demo-token");
    expect(maskAccessToken("short")).toBe("****");
    expect(maskAccessToken("access-sandbox-1234567890-abcd")).toBe(
      "access-sandbox-****abcd"
    );
  });

  it("extracts details from Fern PlaidError shapes", () => {
    const details = extractPlaidError({
      statusCode: 400,
      requestId: "req_hdr",
      body: {
        error_type: "ITEM_ERROR",
        error_code: "ITEM_NOT_FOUND",
        error_message: "The item was not found.",
        request_id: "req_body",
      },
    });

    expect(details).toEqual({
      statusCode: 400,
      errorType: "ITEM_ERROR",
      errorCode: "ITEM_NOT_FOUND",
      errorMessage: "The item was not found.",
      requestId: "req_body",
    });
  });
});

describe("listLinksWithPlaidStatus", () => {
  it("lists database links enriched with live Plaid /item/get and /accounts/get", async () => {
    const db = makeDbRecord();
    const demo = makeDbRecord({
      id: "item_demo",
      itemId: "demo_item",
      accessToken: "access-demo-token",
      institutionName: "Demo Bank",
    });
    const mockDb = makeMockDb([db, demo]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn().mockResolvedValue({
        request_id: "req_list_1",
        item: {
          item_id: "plaid_123",
          institution_id: "ins_109508",
          institution_name: "First Platypus Bank",
          products: ["transactions"],
          billed_products: ["transactions"],
          available_products: ["liabilities"],
          webhook: null,
          consent_expiration_time: null,
          update_type: "background",
          error: null,
        },
        status: {
          transactions: { last_successful_update: "2026-12-07T00:00:00Z" },
        },
      }),
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "plaid_acc_1",
            name: "Plaid Checking",
            mask: "0000",
            type: "depository",
            subtype: "checking",
            balances: { current: 1350.25, iso_currency_code: "USD" },
          },
        ],
      }),
      removePlaidItem: vi.fn(),
    };

    const result = await listLinksWithPlaidStatus({
      prisma: mockDb,
      plaidApi: mockPlaid,
    });

    expect(result).toHaveLength(2);
    expect(result[0].plaid.status).toBe("ok");
    expect(result[0].plaid.products).toEqual(["transactions"]);
    expect(result[0].accounts[0].currentBalance).toBe(1350.25);
    expect(result[0].maskedAccessToken).toBe("access-sandbox-****abcd");
    expect(result[1].plaid.status).toBe("skipped_demo");
    expect(mockPlaid.getPlaidItem).toHaveBeenCalledTimes(1);
  });

  it("reports Plaid API errors per link without aborting the listing", async () => {
    const mockDb = makeMockDb([makeDbRecord()]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn().mockRejectedValue({
        statusCode: 400,
        body: {
          error_type: "INVALID_INPUT",
          error_code: "INVALID_ACCESS_TOKEN",
          error_message: "provided access token is invalid",
          request_id: "req_err_1",
        },
      }),
      fetchPlaidAccounts: vi.fn(),
      removePlaidItem: vi.fn(),
    };

    const result = await listLinksWithPlaidStatus({
      prisma: mockDb,
      plaidApi: mockPlaid,
    });

    expect(result).toHaveLength(1);
    expect(result[0].plaid.status).toBe("error");
    expect(result[0].plaid.apiError?.errorCode).toBe("INVALID_ACCESS_TOKEN");
    expect(result[0].accounts).toHaveLength(1); // falls back to DB accounts
  });

  it("supports direct --access-token inspection without a database", async () => {
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn().mockResolvedValue({
        request_id: "req_direct",
        item: {
          item_id: "direct_item_1",
          institution_id: "ins_1",
          institution_name: "Direct Bank",
          products: ["transactions"],
          billed_products: [],
          available_products: [],
          webhook: null,
          consent_expiration_time: null,
          update_type: "background",
          error: null,
        },
      }),
      fetchPlaidAccounts: vi.fn().mockResolvedValue({ accounts: [] }),
      removePlaidItem: vi.fn(),
    };

    const result = await listLinksWithPlaidStatus({
      plaidApi: mockPlaid,
      accessTokens: ["access-sandbox-direct-9999"],
    });

    expect(result).toHaveLength(1);
    expect(result[0].source).toBe("access_token");
    expect(result[0].itemId).toBe("direct_item_1");
  });
});

describe("removePlaidTarget", () => {
  it("calls Plaid /item/remove and deletes DB records by itemId", async () => {
    const record = makeDbRecord();
    const mockDb = makeMockDb([record]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn(),
      fetchPlaidAccounts: vi.fn(),
      removePlaidItem: vi.fn().mockResolvedValue({ request_id: "req_rem_1" }),
    };

    const res = await removePlaidTarget({
      prisma: mockDb,
      plaidApi: mockPlaid,
      itemId: "plaid_123",
    });

    expect(res.plaidRemoved).toBe(true);
    expect(res.plaidRequestId).toBe("req_rem_1");
    expect(res.dbRemoved).toBe(true);
    expect(res.dbDeletedAccountsCount).toBe(2);
    expect(mockPlaid.removePlaidItem).toHaveBeenCalledWith(record.accessToken);
    expect(mockDb.plaidLink.delete).toHaveBeenCalledWith({
      where: { id: "item_plaid_123" },
    });
  });

  it("supports --dry-run without calling Plaid remove or deleting from DB", async () => {
    const record = makeDbRecord();
    const mockDb = makeMockDb([record]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn(),
      fetchPlaidAccounts: vi.fn(),
      removePlaidItem: vi.fn(),
    };

    const res = await removePlaidTarget({
      prisma: mockDb,
      plaidApi: mockPlaid,
      itemId: "plaid_123",
      dryRun: true,
    });

    expect(res.dryRun).toBe(true);
    expect(res.plaidRemoved).toBe(false);
    expect(res.dbRemoved).toBe(false);
    expect(mockPlaid.removePlaidItem).not.toHaveBeenCalled();
    expect(mockDb.plaidLink.delete).not.toHaveBeenCalled();
  });

  it("supports --plaid-only leaving the DB intact", async () => {
    const record = makeDbRecord();
    const mockDb = makeMockDb([record]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn(),
      fetchPlaidAccounts: vi.fn(),
      removePlaidItem: vi.fn().mockResolvedValue({ request_id: "req_rem_2" }),
    };

    const res = await removePlaidTarget({
      prisma: mockDb,
      plaidApi: mockPlaid,
      linkId: "item_plaid_123",
      plaidOnly: true,
    });

    expect(res.plaidRemoved).toBe(true);
    expect(res.dbRemoved).toBe(false);
    expect(mockDb.plaidLink.delete).not.toHaveBeenCalled();
  });

  it("continues DB cleanup with --force if Plaid returns ITEM_NOT_FOUND", async () => {
    const record = makeDbRecord();
    const mockDb = makeMockDb([record]);
    const mockPlaid: PlaidScriptApi = {
      getPlaidItem: vi.fn(),
      fetchPlaidAccounts: vi.fn(),
      removePlaidItem: vi.fn().mockRejectedValue({
        statusCode: 400,
        body: {
          error_type: "ITEM_ERROR",
          error_code: "ITEM_NOT_FOUND",
          error_message: "item not found",
          request_id: "req_404",
        },
      }),
    };

    const res = await removePlaidTarget({
      prisma: mockDb,
      plaidApi: mockPlaid,
      itemId: "plaid_123",
      force: true,
    });

    expect(res.plaidRemoved).toBe(false);
    expect(res.plaidSkippedReason).toBe("ITEM_NOT_FOUND");
    expect(res.dbRemoved).toBe(true);
    expect(mockDb.plaidLink.delete).toHaveBeenCalled();
  });
});
