import { describe, expect, it } from "vitest";
import { accountFor, accountContext } from "../lib/money";

describe("saved savings goals", () => {
  it("uses the edited goals in the account and coach context", () => {
    const goals = [{ name: "Spring Break", saved: 90.9, target: 400 }];
    const { account } = accountFor([], "Sam", { goals });
    expect(account.goals).toEqual(goals);
    expect(accountContext(account)).toContain("Savings goals: Spring Break: $90.90 of $400.00");
    expect(account.goals.some((goal) => goal.name === "Rainy Day Fund")).toBe(false);
  });

  it("does not restore the two sample goals after all saved goals are deleted", () => {
    expect(accountFor([], "Sam", { goals: [] }).account.goals).toEqual([]);
    expect(accountFor([{ balance: 1000, account_type: "checking" }], "Sam", { goals: [] }).account.goals).toEqual([]);
  });
});