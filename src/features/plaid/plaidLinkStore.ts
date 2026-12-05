export interface StoredPlaidLinkMeta {
  itemId: string;
  institutionName: string;
  environment: "sandbox" | "production" | string;
  /** Server-encrypted AES-GCM handle (opaque; never contains plaintext tokens). */
  sealedItem: string;
  lastSyncedAt: string;
}

const PLAID_LINKS_PREFIX = "moneymate_plaid_links_v1:";
const PLAID_SYNC_EVENT = "moneymate:plaid-links-updated";

function storageKey(userId?: string | null): string {
  return `${PLAID_LINKS_PREFIX}${userId || "guest"}`;
}

export function readStoredPlaidLinks(userId?: string | null): StoredPlaidLinkMeta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is StoredPlaidLinkMeta =>
      Boolean(
        x &&
        typeof x === "object" &&
        typeof (x as StoredPlaidLinkMeta).itemId === "string" &&
        typeof (x as StoredPlaidLinkMeta).institutionName === "string" &&
        typeof (x as StoredPlaidLinkMeta).sealedItem === "string",
      ),
    );
  } catch {
    return [];
  }
}

export function upsertStoredPlaidLink(
  userId: string | null | undefined,
  entry: StoredPlaidLinkMeta,
): StoredPlaidLinkMeta[] {
  const current = readStoredPlaidLinks(userId);
  const idx = current.findIndex(
    (x) =>
      x.itemId === entry.itemId ||
      x.institutionName.toLowerCase() === entry.institutionName.toLowerCase(),
  );
  const next = idx >= 0 ? current.map((x, i) => (i === idx ? entry : x)) : [...current, entry];

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(PLAID_SYNC_EVENT, { detail: { userId } }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeStoredPlaidLink(
  userId: string | null | undefined,
  institutionName: string,
  itemId?: string | undefined,
): StoredPlaidLinkMeta[] {
  const current = readStoredPlaidLinks(userId);
  const next = current.filter(
    (x) =>
      (itemId ? x.itemId !== itemId : true) &&
      x.institutionName.toLowerCase() !== institutionName.toLowerCase(),
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(PLAID_SYNC_EVENT, { detail: { userId } }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export { PLAID_SYNC_EVENT };
