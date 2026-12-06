import { describe, expect, it } from "vitest";
import { passwordIsValid, passwordStrength } from "../lib/password";

describe("password policy", () => {
  it("requires at least 8 characters", () => {
    expect(passwordIsValid("Aa1")).toBe(false);
    expect(passwordIsValid("Aa123456")).toBe(true);
  });

  it("requires an uppercase letter", () => {
    expect(passwordIsValid("aa123456")).toBe(false);
  });

  it("requires a lowercase letter", () => {
    expect(passwordIsValid("AA123456")).toBe(false);
  });

  it("requires a number", () => {
    expect(passwordIsValid("AaBbCcDd")).toBe(false);
  });

  it("rates a long password with a symbol as strong", () => {
    expect(passwordStrength("MoneyMate2026!")).toEqual({ label: "Strong", score: 4 });
  });
});
