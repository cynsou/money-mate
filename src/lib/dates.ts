/** Calendar-date helpers use date-only strings, never browser-local midnight. */
export function todayDate(timezone = "America/New_York", now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}

export function displayDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${date}T12:00:00Z`));
}

export type TransactionFilters = { period: "30" | "all" | "custom"; from?: string; to?: string; page: number };

export function transactionFilters(search: Record<string, unknown>): TransactionFilters {
  const period = search['period'] === "all" || search['period'] === "custom" ? search['period'] : "30";
  const from = validDate(search['from']) ? search['from'] : undefined;
  const to = validDate(search['to']) ? search['to'] : undefined;
  const page = Math.max(1, Math.min(1000000, Math.floor(Number(search['page'])) || 1));
  return { period, page, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

export function transactionBounds(filters: TransactionFilters, today: string): { from?: string; to?: string } {
  if (filters.period === "all") return {};
  if (filters.period === "30") return { from: shiftDate(today, -29), to: today };
  return { from: filters.from ?? shiftDate(today, -29), to: filters.to ?? today };
}