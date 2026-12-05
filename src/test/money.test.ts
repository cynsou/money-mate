import { describe, expect, it } from "vitest";
import { accountFor, amountInput, buildAlerts, money, safeToSpend, starterBudget, demoAccount } from "../lib/money";

describe("amount display", () => {
  it("always shows two decimal digits", () => {
    expect(money(0.9)).toBe("$0.90");
    expect(money(80)).toBe("$80.00");
    expect(money(200.9)).toBe("$200.90");
    expect(money(200.9, "CAD")).toBe("CA$200.90");
  });

  it("editing fields start with two decimal digits", () => {
    expect(amountInput(0.9)).toBe("0.90");
    expect(amountInput(80)).toBe("80.00");
    expect(amountInput(200.9)).toBe("200.90");
  });
});

describe("safe to spend", () => {
  it("$500 balance with $480 rent and the default $50 buffer leaves -$30", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }])).toBe(-30);
  });

  it("subtracts the user's chosen safety buffer", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }], 20)).toBe(0);
  });

  it("allows a zero buffer", () => {
    expect(safeToSpend(500, [{ name: "Rent", amount: 480, dueInDays: 1 }], 0)).toBe(20);
  });

  it("ignores bills due after the window", () => {
    expect(safeToSpend(500, [{ name: "Later", amount: 100, dueInDays: 30 }], 50)).toBe(450);
  });
});

describe("watch out warnings", () => {
  it("warns when money left after bills drops below the $50 buffer", () => {
    const a = { ...demoAccount, balance: 500, bills: [{ name: "Rent", amount: 480, dueInDays: 1 }] };
    expect(buildAlerts(a).some((x) => x.title === "Running low")).toBe(true);
  });

  it("uses the user's custom buffer for warnings", () => {
    const a = { ...demoAccount, balance: 700, safetyBuffer: 200, bills: [{ name: "Rent", amount: 480, dueInDays: 10 }] };
    expect(buildAlerts(a).some((x) => x.title === "Running low")).toBe(false);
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

describe("which balance the app uses", () => {
  it("uses the sum of saved bank accounts when there are some", () => {
    expect(accountFor([{ balance: 100, account_type: "checking" }, { balance: 50.5, account_type: "credit" }], "Sam").account.balance).toBe(150.5);
    expect(accountFor([{ balance: 100, account_type: "checking" }], "Sam").isSample).toBe(false);
  });

  it("excludes every savings balance from Safe to Spend", () => {
    const { account } = accountFor([
      { balance: 1000, account_type: "checking" },
      { balance: 200.90, account_type: "savings" },
      { balance: 3000, account_type: "savings" },
    ], "Sam", { bills: demoAccount.bills });
    expect(account.balance).toBe(1000);
    expect(safeToSpend(account.balance, account.bills, account.safetyBuffer)).toBe(425);
  });

  it("uses zero rather than a sample balance when only savings accounts exist", () => {
    const { account, isSample } = accountFor([{ balance: 5000, account_type: "savings" }], "Sam", { bills: demoAccount.bills });
    expect(account.balance).toBe(0);
    expect(isSample).toBe(false);
    expect(safeToSpend(account.balance, account.bills, account.safetyBuffer)).toBe(-575);
  });

  it("keeps an initialized account empty rather than restoring samples", () => {
    const result = accountFor([], "Sam");
    expect(result.isSample).toBe(false);
    expect(result.account.balance).toBe(0);
    expect(result.account.bills).toEqual([]);
    expect(result.account.transactions).toEqual([]);
    expect(result.account.goals).toEqual([]);
    expect(result.account.monthlyIncome).toBe(0);
  });
});
