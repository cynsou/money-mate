import { describe, expect, it } from "vitest";
import { accountContext, accountFor, budgetRemaining, primaryBudget, starterBudget, validateBudget, type Budget } from "../lib/money";

const original: Budget = { id: "original", name: "Starter budget", monthly_income: 1400, needs: 700, wants: 420, savings: 280, is_primary: true, is_test: true };
const scenario: Budget = { id: "scenario", name: "Summer job", monthly_income: 2000.90, needs: 1000.50, wants: 400.20, savings: 600.20, is_primary: false, is_test: false };

describe("budget scenarios", () => {
  it("uses only the marked primary rather than another what-if scenario", () => {
    expect(primaryBudget([scenario, original])).toEqual(original);
    expect(primaryBudget([{ ...original, is_primary: false }, { ...scenario, is_primary: true }])).toEqual({ ...scenario, is_primary: true });
  });
  it("does not restore the test budget after all budgets are deleted", () => {
    expect(primaryBudget([])).toBeNull();
    expect(accountFor([], "Sam", { budget: primaryBudget([]) }).account.budget).toBeNull();
  });
  it("links the 1400 test income to the existing 700/420/280 starter amounts", () => {
    expect(starterBudget(1400)).toEqual({ needs: 700, wants: 420, savings: 280 });
  });
  it("preserves cents and balances the default split to the income", () => {
    expect(starterBudget(2000.90)).toEqual({ needs: 1000.45, wants: 600.27, savings: 400.18 });
  });
  it("rejects overallocated budgets but allows unallocated money", () => {
    expect(validateBudget({ ...original, needs: 701 })).not.toBeNull();
    expect(validateBudget({ ...original, needs: 600 })).toBeNull();
    expect(budgetRemaining({ ...original, needs: 600 })).toBe(100);
    expect(budgetRemaining(scenario)).toBe(0);
  });
  it("gives the coach the selected primary budget with its actual amounts", () => {
    const account = accountFor([], "Sam", { budget: { ...scenario, is_primary: true } }).account;
    expect(accountContext(account)).toContain("Primary budget: Summer job; monthly income $2,000.90; needs $1,000.50; wants $400.20; savings $600.20");
  });
});