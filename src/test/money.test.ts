import { describe, expect, it } from "vitest";
import { buildAlerts, safeToSpend, starterBudget, demoAccount } from "../lib/money";

describe("safe to spend", () => {
  it("$500 balance with $480 rent due tomorrow leaves $20", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }])).toBe(20);
  });
  it("ignores bills due after the window", () => {
    expect(safeToSpend(500, [{ name: "Later", amount: 100, dueInDays: 30 }])).toBe(500);
  });
});

describe("watch out warnings", () => {
  it("warns when safe to spend drops below $50", () => {
    const a = { ...demoAccount, balance: 500, bills: [{ name: "Rent", amount: 480, dueInDays: 1 }] };
    expect(buildAlerts(a).some((x) => x.title === "Running low")).toBe(true);
  });
  it("no low-balance warning with plenty left", () => {
    const a = { ...demoAccount, balance: 2000, bills: [{ name: "Rent", amount: 480, dueInDays: 10 }] };
    expect(buildAlerts(a)).toHaveLength(0);
  });
});

describe("50/30/20 starter budget", () => {
  it("splits income", () => {
    expect(starterBudget(1000)).toEqual({ needs: 500, wants: 300, savings: 200 });
  });
});

import { accountFor } from "../lib/money";
describe("which balance the app uses", () => {
  it("uses the sum of saved bank accounts when there are some", () => {
    expect(accountFor([100, 50.5], "Sam").account.balance).toBe(150.5);
    expect(accountFor([100], "Sam").isSample).toBe(false);
  });
  it("falls back to the sample account with no saved accounts", () => {
    expect(accountFor([], "Sam").isSample).toBe(true);
  });
});
