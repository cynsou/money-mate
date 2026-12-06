import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  createPlaidClient,
  PlaidApiError,
  PlaidConfigError,
  plaidConfigFromEnv,
  type PlaidConfig,
  type SyncTransactionsResponse,
} from "../../supabase/functions/_shared/plaid-client";
import {
  importsTransactions,
  mapAccountType,
  planSync,
  type PlaidAccount,
  type PlaidTransaction,
} from "../../supabase/functions/_shared/plaid-transform";
import { autoBucketMerchant } from "./userLedger";
import type { Bucket, Transaction } from "./money";

interface SealedPayload {
  v: 1;
  userId: string;
  itemId: string;
  accessToken: string;
  institutionName: string;
}

export interface SyncedBankAccountSummary {
  id: string;
  bank_name: string;
  nickname: string;
  account_type: "checking" | "savings";
  last4: string;
  balance: number;
}

export interface PlaidSyncBundle {
  plaidItemId: string;
  institutionName: string;
  environment: "sandbox" | "production";
  sealedItem: string;
  accounts: SyncedBankAccountSummary[];
  transactions: Transaction[];
  syncedAt: string;
}

function getEnv(name: string): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  return process.env[name];
}

export function getPlaidServerConfigOrNull(): PlaidConfig | null {
  try {
    return plaidConfigFromEnv(getEnv);
  } catch {
    return null;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(encoded: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(Buffer.from(encoded, "base64url"));
}

async function deriveUserKey(secret: string, userId: string): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`moneymate-plaid-v1:${secret}:${userId}`);
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/**
 * Encrypts a Plaid Item's access_token with AES-256-GCM keyed by PLAID_SECRET + userId
 * so the raw access_token never leaves the server while stateless server functions can
 * reopen the exact same Plaid Link in update mode (`account_selection_enabled: true`).
 */
export async function sealPlaidItem(
  secret: string,
  payload: Omit<SealedPayload, "v">,
): Promise<string> {
  const key = await deriveUserKey(secret, payload.userId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(payload.userId);
  const encoded = new TextEncoder().encode(JSON.stringify({ v: 1, ...payload }));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    encoded,
  );
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function unsealPlaidItem(
  secret: string,
  userId: string,
  token: string,
): Promise<SealedPayload> {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Invalid bank link reference. Please reconnect your bank.");
  }
  const key = await deriveUserKey(secret, userId);
  const iv = fromBase64Url(parts[0]);
  const cipher = fromBase64Url(parts[1]);
  const aad = new TextEncoder().encode(userId);

  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      cipher,
    );
  } catch {
    throw new Error("Saved bank session expired or belongs to another account. Please reconnect.");
  }

  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as SealedPayload;
  if (parsed.v !== 1 || parsed.userId !== userId || !parsed.accessToken) {
    throw new Error("Invalid bank session payload.");
  }
  return parsed;
}

/**
 * Builds the Plaid `/link/token/create` request body for either:
 *  - Initial bank connection (`mode: "connect"`)
 *  - Same-link account selection / credential update (`mode: "update"`)
 */
export function buildLinkTokenRequestBody(input: {
  clientUserId: string;
  accessToken?: string | undefined;
}): Record<string, unknown> {
  if (input.accessToken) {
    return {
      client_name: "MoneyMate",
      user: { client_user_id: input.clientUserId },
      country_codes: ["US"],
      language: "en",
      access_token: input.accessToken,
      update: { account_selection_enabled: true },
    };
  }

  return {
    client_name: "MoneyMate",
    user: { client_user_id: input.clientUserId },
    products: ["transactions"],
    country_codes: ["US"],
    language: "en",
    transactions: { days_requested: 90 },
  };
}

export async function createServerPlaidLinkToken(
  userId: string,
  options?: { sealedItem?: string | undefined },
  fetchFn: typeof fetch = fetch,
): Promise<{
  configured: boolean;
  link_token?: string;
  expiration?: string;
  environment: "sandbox" | "production";
  mode: "connect" | "update";
  missingSecrets?: string[];
}> {
  const config = getPlaidServerConfigOrNull();
  if (!config) {
    return {
      configured: false,
      environment: "sandbox",
      mode: options?.sealedItem ? "update" : "connect",
      missingSecrets: ["PLAID_CLIENT_ID", "PLAID_SECRET"],
    };
  }

  const plaid = createPlaidClient(config, fetchFn);
  let accessToken: string | undefined;
  if (options?.sealedItem) {
    const unsealed = await unsealPlaidItem(config.secret, userId, options.sealedItem);
    accessToken = unsealed.accessToken;
  }

  const body = buildLinkTokenRequestBody({ clientUserId: userId, accessToken });
  const res = await plaid.post<{ link_token: string; expiration: string }>(
    "/link/token/create",
    body,
  );

  return {
    configured: true,
    link_token: res.link_token,
    expiration: res.expiration,
    environment: config.env,
    mode: accessToken ? "update" : "connect",
  };
}

/** Maps a Plaid Personal Finance Category + merchant into MoneyMate's 6 student buckets. */
export function mapPlaidTxToStudentBucket(tx: PlaidTransaction): Bucket {
  const primary = tx.personal_finance_category?.primary?.toUpperCase() ?? "";
  const detailed = tx.personal_finance_category?.detailed?.toUpperCase() ?? "";
  const label = `${tx.merchant_name ?? ""} ${tx.name ?? ""}`;

  if (
    primary === "RENT_AND_UTILITIES" ||
    detailed.includes("RENT") ||
    detailed.includes("UTILITIES")
  ) {
    return "Rent";
  }
  if (
    detailed.includes("SUBSCRIPTION") ||
    /\b(spotify|netflix|hulu|apple|icloud|prime|chegg|quizlet|chatgpt|planet fitness|gym)\b/i.test(
      label,
    )
  ) {
    return "Subscriptions";
  }
  if (primary === "TRANSPORTATION" || primary === "TRAVEL") {
    return "Transport";
  }
  if (
    detailed.includes("EDUCATION") ||
    detailed.includes("TUITION") ||
    detailed.includes("BOOKSTORES")
  ) {
    return "School";
  }
  if (primary === "ENTERTAINMENT" || primary === "RECREATION") {
    return "Fun";
  }
  if (primary === "FOOD_AND_DRINK" || primary === "GENERAL_MERCHANDISE") {
    return "Food";
  }
  return autoBucketMerchant(label);
}

/** Converts Plaid Sandbox transactions into MoneyMate's client ledger Transaction list. */
export function convertPlaidTransactionsForLedger(
  plaidTxs: PlaidTransaction[],
  importableAccountIds: Set<string>,
  now: Date = new Date(),
): Transaction[] {
  const results: Transaction[] = [];
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  for (const t of plaidTxs) {
    if (!importableAccountIds.has(t.account_id)) continue;
    // In Plaid, positive amount = money leaving the account (purchases/bills); negative = deposits/refunds.
    if (typeof t.amount !== "number" || !Number.isFinite(t.amount) || t.amount <= 0) continue;

    const primary = t.personal_finance_category?.primary?.toUpperCase() ?? "";
    if (primary === "TRANSFER_IN" || primary === "TRANSFER_OUT" || primary === "LOAN_PAYMENTS") {
      continue;
    }

    const parts = (t.date ?? "").split("-").map(Number);
    const txUtc =
      parts.length === 3 && parts[0] && parts[1] && parts[2]
        ? Date.UTC(parts[0], parts[1] - 1, parts[2])
        : todayUtc;
    const daysAgo = Math.max(0, Math.round((todayUtc - txUtc) / 86_400_000));
    const bucket = mapPlaidTxToStudentBucket(t);
    const merchant = (t.merchant_name ?? t.name ?? "Card purchase").trim().slice(0, 100);

    results.push({
      id: `plaid-${t.transaction_id}`,
      merchant: merchant || "Card purchase",
      amount: Math.round(t.amount * 100) / 100,
      daysAgo,
      bucket,
      isRecurring: bucket === "Subscriptions",
    });
  }

  return results.sort((a, b) => a.daysAgo - b.daysAgo).slice(0, 150);
}

/** Filters Plaid depository accounts into rows valid for `public.bank_accounts` (`checking` | `savings`). */
export function toSupabaseBankAccountInputs(
  institutionName: string,
  plaidAccounts: PlaidAccount[],
): Array<{
  bank_name: string;
  nickname: string;
  account_type: "checking" | "savings";
  last4: string;
  balance: number;
}> {
  const rows: Array<{
    bank_name: string;
    nickname: string;
    account_type: "checking" | "savings";
    last4: string;
    balance: number;
  }> = [];

  for (const acc of plaidAccounts) {
    const mapped = mapAccountType(acc.type, acc.subtype);
    if (mapped !== "checking" && mapped !== "savings") continue;
    const rawBalance = acc.balances.available ?? acc.balances.current ?? 0;
    const balance = Number.isFinite(rawBalance) ? Math.round(rawBalance * 100) / 100 : 0;
    const last4 = (acc.mask ?? "").replace(/\D/g, "").slice(0, 4);
    const nickname = (acc.name || acc.official_name || `${institutionName} ${mapped}`).trim();

    rows.push({
      bank_name: institutionName.trim() || "Connected Bank",
      nickname,
      account_type: mapped,
      last4,
      balance,
    });
  }

  return rows;
}

async function pullTransactionsWithRetry(
  plaid: ReturnType<typeof createPlaidClient>,
  accessToken: string,
): Promise<{ pages: SyncTransactionsResponse[]; accounts: PlaidAccount[] | undefined }> {
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  const collectOnce = async () => {
    const pages: SyncTransactionsResponse[] = [];
    let cursor: string | null = null;
    let accounts: PlaidAccount[] | undefined;
    let status: string | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await plaid.syncTransactions(accessToken, cursor);
      pages.push(page);
      accounts = page.accounts ?? accounts;
      status = page.transactions_update_status ?? status;
      cursor = page.next_cursor;
      if (!page.has_more) break;
    }
    return { pages, accounts, status };
  };

  let res = await collectOnce();
  for (
    let attempt = 0;
    attempt < 2 && res.status === "NOT_READY" && planSync(res.pages).upserts.length === 0;
    attempt++
  ) {
    await sleep(1500);
    res = await collectOnce();
  }
  return { pages: res.pages, accounts: res.accounts };
}

/**
 * Reconciles a bank's selected depository accounts into `public.bank_accounts`:
 *  - Updates balances & nicknames for matching existing rows (`bank_name` + `account_type` + `last4`)
 *  - Inserts newly selected accounts (e.g. when a user adds Savings on the same Plaid link!)
 *  - Removes deselected rows from that institution when `pruneUnselectedForBank` is true (update mode)
 */
async function reconcileBankAccountsTable(
  supabase: SupabaseClient<Database>,
  userId: string,
  institutionName: string,
  incoming: ReturnType<typeof toSupabaseBankAccountInputs>,
  pruneUnselectedForBank: boolean,
): Promise<SyncedBankAccountSummary[]> {
  const { data: existingRows, error: selectErr } = await supabase
    .from("bank_accounts")
    .select("id, bank_name, nickname, account_type, last4, balance")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (selectErr) {
    throw new Error("Couldn't read your saved bank accounts.");
  }

  const sameBank = (existingRows ?? []).filter(
    (r) => r.bank_name.toLowerCase() === institutionName.trim().toLowerCase(),
  );

  const matchedExistingIds = new Set<string>();
  const savedSummaries: SyncedBankAccountSummary[] = [];

  for (const row of incoming) {
    const match = sameBank.find(
      (ex) =>
        !matchedExistingIds.has(ex.id) &&
        ex.account_type === row.account_type &&
        (ex.last4 === row.last4 || (!ex.last4 && ex.nickname === row.nickname)),
    );

    if (match) {
      matchedExistingIds.add(match.id);
      const { data: updated, error: updErr } = await supabase
        .from("bank_accounts")
        .update({
          nickname: row.nickname,
          balance: row.balance,
          last4: row.last4,
        })
        .eq("id", match.id)
        .select("id, bank_name, nickname, account_type, last4, balance")
        .single();
      if (updErr) throw new Error("Couldn't update your linked bank balance.");
      savedSummaries.push({
        id: updated.id,
        bank_name: updated.bank_name,
        nickname: updated.nickname,
        account_type: updated.account_type === "savings" ? "savings" : "checking",
        last4: updated.last4,
        balance: Number(updated.balance),
      });
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("bank_accounts")
        .insert({
          bank_name: row.bank_name,
          nickname: row.nickname,
          account_type: row.account_type,
          last4: row.last4,
          balance: row.balance,
        })
        .select("id, bank_name, nickname, account_type, last4, balance")
        .single();
      if (insErr) throw new Error("Couldn't save your newly linked bank account.");
      savedSummaries.push({
        id: inserted.id,
        bank_name: inserted.bank_name,
        nickname: inserted.nickname,
        account_type: inserted.account_type === "savings" ? "savings" : "checking",
        last4: inserted.last4,
        balance: Number(inserted.balance),
      });
    }
  }

  if (pruneUnselectedForBank && incoming.length > 0) {
    const staleIds = sameBank.filter((ex) => !matchedExistingIds.has(ex.id)).map((ex) => ex.id);
    if (staleIds.length > 0) {
      await supabase.from("bank_accounts").delete().in("id", staleIds);
    }
  }

  return savedSummaries;
}

export async function exchangeOrUpdatePlaidConnection(input: {
  supabase: SupabaseClient<Database>;
  userId: string;
  publicToken?: string | undefined;
  sealedItem?: string | undefined;
  institutionName?: string | undefined;
  fetchFn?: typeof fetch;
}): Promise<PlaidSyncBundle> {
  const config = plaidConfigFromEnv(getEnv);
  const plaid = createPlaidClient(config, input.fetchFn ?? fetch);

  let accessToken: string;
  let itemId: string;
  let institutionName = input.institutionName?.trim() || "";
  const isUpdateMode = Boolean(input.sealedItem);

  if (input.sealedItem && !input.publicToken) {
    const unsealed = await unsealPlaidItem(config.secret, input.userId, input.sealedItem);
    accessToken = unsealed.accessToken;
    itemId = unsealed.itemId;
    institutionName = institutionName || unsealed.institutionName;
  } else if (input.publicToken) {
    try {
      const exchanged = await plaid.exchangePublicToken(input.publicToken);
      accessToken = exchanged.access_token;
      itemId = exchanged.item_id;
    } catch (e) {
      if (input.sealedItem) {
        const unsealed = await unsealPlaidItem(config.secret, input.userId, input.sealedItem);
        accessToken = unsealed.accessToken;
        itemId = unsealed.itemId;
        institutionName = institutionName || unsealed.institutionName;
      } else {
        throw e;
      }
    }
  } else {
    throw new PlaidConfigError("Missing public_token or saved bank connection.");
  }

  const { accounts: plaidAccounts, institutionId } = await plaid.getAccounts(accessToken);

  if (!institutionName && institutionId) {
    try {
      const inst = await plaid.getInstitution(institutionId);
      institutionName = inst.name;
    } catch {
      institutionName = "Connected Bank";
    }
  }
  if (!institutionName) institutionName = "Connected Bank";

  const accountInputs = toSupabaseBankAccountInputs(institutionName, plaidAccounts);
  const savedAccounts = await reconcileBankAccountsTable(
    input.supabase,
    input.userId,
    institutionName,
    accountInputs,
    isUpdateMode,
  );

  const importableIds = new Set(
    plaidAccounts
      .filter((a) => importsTransactions(mapAccountType(a.type, a.subtype)))
      .map((a) => a.account_id),
  );

  let transactions: Transaction[] = [];
  try {
    const synced = await pullTransactionsWithRetry(plaid, accessToken);
    const plan = planSync(synced.pages);
    transactions = convertPlaidTransactionsForLedger(plan.upserts, importableIds);
  } catch (e) {
    if (e instanceof PlaidApiError) {
      console.warn("Plaid transactions sync deferred:", e.errorCode);
    }
  }

  const sealedItem = await sealPlaidItem(config.secret, {
    userId: input.userId,
    itemId,
    accessToken,
    institutionName,
  });

  return {
    plaidItemId: itemId,
    institutionName,
    environment: config.env,
    sealedItem,
    accounts: savedAccounts,
    transactions,
    syncedAt: new Date().toISOString(),
  };
}

export async function disconnectPlaidConnection(input: {
  supabase: SupabaseClient<Database>;
  userId: string;
  sealedItem?: string | undefined;
  institutionName: string;
  fetchFn?: typeof fetch;
}): Promise<void> {
  const config = getPlaidServerConfigOrNull();
  if (config && input.sealedItem) {
    try {
      const unsealed = await unsealPlaidItem(config.secret, input.userId, input.sealedItem);
      const plaid = createPlaidClient(config, input.fetchFn ?? fetch);
      await plaid.removeItem(unsealed.accessToken);
    } catch {
      // Proceed to remove local bank rows even if remote token was already revoked
    }
  }

  await input.supabase
    .from("bank_accounts")
    .delete()
    .eq("user_id", input.userId)
    .eq("bank_name", input.institutionName);
}
