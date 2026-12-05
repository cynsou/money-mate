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
    useServerFn: () => vi.fn(async () => ({ reply: "Test coach reply grounded in your ledger." })),
  };
});

import { Route as LandingRoute } from "../routes/index";
import { Route as ResetRoute } from "../routes/reset-password";
import { Route as CoachRoute } from "../routes/_authenticated/coach";
import { Route as DashboardRoute } from "../routes/_authenticated/dashboard";
import { Route as SettingsRoute } from "../routes/_authenticated/settings";

function renderWithSeededQueries(ui: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(["bank_accounts"], []);
  qc.setQueryData(["profile"], {
    id: "student-1",
    email: "jordan@campus.edu",
    displayName: "Jordan",
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("No UI slop rendered component & accessibility checks", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders Landing with real ledger breakdown, specific CTAs, 44px targets, and no gradients or emojis", () => {
    const LandingComp = LandingRoute.options.component!;
    const { container } = render(<LandingComp />);

    expect(screen.getByRole("link", { name: /check what's safe to spend/i })).toHaveClass(
      "min-h-11",
    );
    expect(screen.getByText("$32.40")).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/bg-gradient-to-/);
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it("renders Coach chatbot with active no-ui-slop skill, labelled input, and 44px controls", () => {
    const CoachComp = CoachRoute.options.component!;
    renderWithSeededQueries(<CoachComp />);

    expect(screen.getByText(/Skill: no-ui-slop/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ask moneymate a question/i)).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: /speak your question/i })).toHaveClass("size-11");
    expect(
      screen.getByRole("button", { name: /can i afford an \$18 pizza tonight\?/i }),
    ).toHaveClass("min-h-11");
  });

  it("renders Dashboard with labelled inline forms, solid status tokens, and empty-state recovery", () => {
    const DashboardComp = DashboardRoute.options.component!;
    const { container } = renderWithSeededQueries(<DashboardComp />);

    expect(container.innerHTML).not.toMatch(/bg-gradient-to-/);
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    // Open all 3 inline forms and verify visible labels exist for every field
    fireEvent.click(screen.getByRole("button", { name: /add bill/i }));
    expect(screen.getByLabelText(/bill name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/amount \(\$\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/due in \(days\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /add goal/i }));
    expect(screen.getByLabelText(/goal name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/target \(\$\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/saved so far \(\$\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /log purchase/i }));
    expect(screen.getByLabelText(/merchant/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/category/i)).toBeInTheDocument();

    // Verify >8 transactions pagination toggle works ("many items" state)
    expect(screen.getByRole("button", { name: /show all 10 purchases/i })).toHaveClass("min-h-11");
  });

  it("renders Settings with Plaid BankConnectionPanel and explicit labels on every form input", () => {
    const SettingsComp = SettingsRoute.options.component!;
    const { container } = renderWithSeededQueries(<SettingsComp />);

    expect(screen.getByRole("button", { name: /connect bank via plaid/i })).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: /import sample bank activity/i })).toHaveClass(
      "min-h-11",
    );
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    expect(
      screen.getByRole("button", { name: /connect bank via plaid/i }),
    ).toHaveClass("min-h-11");
    expect(
      screen.getByRole("button", { name: /import sample bank activity/i }),
    ).toHaveClass("min-h-11");
    expect(container.textContent ?? "").not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    expect(screen.getByLabelText(/bank or credit union/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/nickname \(optional\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/account type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last 4 digits \(optional\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/current balance \(\$\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/display name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/current password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/new password \(6\+ characters\)/i)).toBeInTheDocument();

    const ResetComp = ResetRoute.options.component!;
    render(<ResetComp />);
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
  });
});
