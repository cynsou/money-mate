import { describe, expect, it } from "vitest";
import { daysBetween, shiftDate, todayDate, transactionBounds, transactionFilters, validDate } from "../lib/dates";
import { financialPreferences } from "../lib/money";

describe("transaction dates", () => {
  it("defaults to exactly the last 30 calendar days including today", () => {
    expect(transactionBounds(transactionFilters({}), "2026-12-05")).toEqual({ from: "2026-11-06", to: "2026-12-05" });
    expect(daysBetween("2026-11-06", "2026-12-05") + 1).toBe(30);
  });
  it("removes both bounds for all-time history", () => {
    expect(transactionBounds({ period: "all", page: 1 }, "2026-12-05")).toEqual({});
  });
  it("uses both custom bounds without shifting selected dates", () => {
    expect(transactionBounds({ period: "custom", page: 1, from: "2026-10-01", to: "2026-10-31" }, "2026-12-05")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });
  it("rejects invalid calendar dates and normalizes invalid page values", () => {
    expect(validDate("2026-02-30")).toBe(false);
    expect(transactionFilters({ period: "invalid", from: "2026-02-30", page: -1 })).toEqual({ period: "30", page: 1 });
  });
  it("computes today using the saved timezone", () => {
    expect(todayDate("America/New_York", new Date("2026-12-05T02:00:00Z"))).toBe("2026-12-04");
  });
  it("keeps bill due dates fixed while reducing the days-until-due each day", () => {
    const row = { id: "bill", kind: "bill", name: "Rent", amount: 480, day_offset: 1, bucket: "Rent", is_test: true, entry_date: "2026-12-06" };
    expect(financialPreferences([row], "2026-12-05").bills).toEqual([{ name: "Rent", amount: 480, dueDate: "2026-12-06", dueInDays: 1 }]);
    expect(financialPreferences([row], "2026-12-06").bills[0]?.dueInDays).toBe(0);
    expect(financialPreferences([row], "2026-12-07").bills[0]?.dueInDays).toBe(-1);
  });
  it("keeps purchase dates fixed and handles month boundaries", () => {
    const row = { id: "purchase", kind: "transaction", name: "Coffee", amount: 5.75, day_offset: 0, bucket: "Food", is_test: true, entry_date: "2026-11-30" };
    expect(financialPreferences([row], "2026-12-05").transactions[0]).toMatchObject({ date: "2026-11-30", daysAgo: 5 });
    expect(shiftDate("2026-12-01", -1)).toBe("2026-11-30");
  });
});