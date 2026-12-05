import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({
      children,
      to,
      className,
    }: {
      children: ReactNode;
      to?: string;
      className?: string;
    }) => (
      <a href={to ?? "#"} className={className}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: () =>
      vi.fn(async () => ({
        configured: true,
        environment: "sandbox",
        requiredSecrets: [],
        reply: "Test coach reply grounded in your ledger.",
      })),
  };
});

import { Route as LandingRoute } from "../routes/index";
import { Route as AuthRoute } from "../routes/auth";
import { Route as ResetRoute } from "../routes/reset-password";
import { Route as BanksRoute } from "../routes/_authenticated/banks";
import { Route as CoachRoute } from "../routes/_authenticated/coach";
import { Route as DashboardRoute } from "../routes/_authenticated/dashboard";
import { Route as SettingsRoute } from "../routes/_authenticated/settings";

function renderWithSeededQueries(
  ui: ReactNode,
  savedAccounts: Array<{
    id: string;
    bank_name: string;
    nickname: string;
    account_type: string;
    last4: string;
    balance: number;
  }> = [],
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(["bank_accounts"], savedAccounts);
  qc.setQueryData(["profile"], {
    id: "student-1",
    email: "jordan@campus.edu",
    displayName: "Jordan",
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("No UI slop & Plaid bank verification UI checks", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders Landing with clear Plaid sign-up CTA, 44px targets, and no gradients or emojis", () => {
    const LandingComp = LandingRoute.options.component!;
    const { container } = render(<LandingComp />);

    expect(screen.getByRole("link", { name: /sign up & connect bank with plaid/i })).toHaveClass(
      "min-h-11",
    );
    expect(screen.getByText("$32.40")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/bg-gradient-to-/);
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it("renders Sign Up with explicit 2-step Plaid onboarding progress and labelled inputs", () => {
    vi.spyOn(AuthRoute, "useSearch").mockReturnValue({ mode: "signup" });
    const AuthComp = AuthRoute.options.component!;
    render(<AuthComp />);

    expect(screen.getByText(/1\. Create login/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Verify bank via Plaid/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create login & continue to plaid/i })).toHaveClass(
      "min-h-11",
    );
  });

  it("renders Bank Accounts page in onboarding and linked states with same-link update action", () => {
    vi.spyOn(BanksRoute, "useSearch").mockReturnValue({ onboarding: true });
    const BanksComp = BanksRoute.options.component!;

    // 1. Unlinked onboarding state
    const { unmount } = renderWithSeededQueries(<BanksComp />, []);
    expect(screen.getByText(/Step 2: Connect bank via Plaid/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /verify & add bank with plaid/i })).toHaveClass(
      "min-h-11",
    );
    unmount();

    // 2. Post-login linked state: shows Update or add accounts on same link
    vi.spyOn(BanksRoute, "useSearch").mockReturnValue({});
    renderWithSeededQueries(<BanksComp />, [
      {
        id: "acc-1",
        bank_name: "First Platypus Bank",
        nickname: "Plaid Checking",
        account_type: "checking",
        last4: "0000",
        balance: 620.5,
      },
    ]);
    expect(
      screen.getByRole("button", { name: /update or add accounts on same link/i }),
    ).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: /sync balances & transactions/i })).toHaveClass(
      "min-h-11",
    );
    expect(screen.getByRole("button", { name: /link another bank/i })).toHaveClass("min-h-11");
  });

  it("renders Coach chatbot with active no-ui-slop skill, labelled input, and 44px controls", () => {
    const CoachComp = CoachRoute.options.component!;
    renderWithSeededQueries(<CoachComp />);

    expect(screen.getByText(/Skill: no-ui-slop/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ask moneymate a question/i)).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: /speak your question/i })).toHaveClass("size-11");
  });

  it("renders Dashboard with Plaid verification banner, labelled inline forms, and pagination", () => {
    const DashboardComp = DashboardRoute.options.component!;
    const { container, unmount } = renderWithSeededQueries(<DashboardComp />, []);

    expect(screen.getByRole("link", { name: /verify & add bank with plaid/i })).toHaveClass(
      "min-h-11",
    );
    expect(container.innerHTML).not.toMatch(/bg-gradient-to-/);
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    fireEvent.click(screen.getByRole("button", { name: /add bill/i }));
    expect(screen.getByLabelText(/bill name/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /show all 10 purchases/i })).toHaveClass("min-h-11");
    unmount();

    // When accounts ARE linked, Dashboard shows Update or add accounts (Plaid)
    renderWithSeededQueries(<DashboardComp />, [
      {
        id: "acc-1",
        bank_name: "First Platypus Bank",
        nickname: "Plaid Checking",
        account_type: "checking",
        last4: "0000",
        balance: 850,
      },
    ]);
    expect(screen.getByRole("link", { name: /update or add accounts \(plaid\)/i })).toHaveClass(
      "min-h-11",
    );
  });

  it("renders Settings and Reset Password with explicit labels on every form input", () => {
    const SettingsComp = SettingsRoute.options.component!;
    renderWithSeededQueries(<SettingsComp />);

    expect(screen.getByLabelText(/bank or credit union/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/current balance \(\$\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/display name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/current password/i)).toBeInTheDocument();

    const ResetComp = ResetRoute.options.component!;
    render(<ResetComp />);
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
  });
});
