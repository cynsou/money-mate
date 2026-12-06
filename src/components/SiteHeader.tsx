import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

   async function signOut() {
    setSigningOut(true);
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const linkCls =
    "inline-flex min-h-11 items-center rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
  const active = { className: "bg-secondary font-semibold text-secondary-foreground" };

  return (
    <header className="border-b border-border/80 bg-background">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <Link
          to={signedIn ? "/dashboard" : "/"}
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2"
        >
          <img src="/favicon.svg" alt="" width={28} height={28} className="size-7 shrink-0" />
          <span className="font-display text-xl font-extrabold tracking-tight text-foreground">
            MoneyMate
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1">
          {signedIn ? (
            <>
              <Link to="/dashboard" className={linkCls} activeProps={active}>
                Ledger
              </Link>
              <Link to="/banks" className={linkCls} activeProps={active}>
                Bank Accounts
              </Link>
              <Link to="/coach" className={linkCls} activeProps={active}>
                Ask Coach
              </Link>
              <Link to="/settings" className={linkCls} activeProps={active}>
                Settings
              </Link>
              <Button
                type="button"
                onClick={signOut}
                disabled={signingOut}
                className="ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-danger-soft-border bg-danger-soft px-3.5 py-2 text-sm font-semibold text-danger-soft-foreground transition-colors hover:bg-danger-soft-hover disabled:opacity-60"
              >
                <LogOut className="size-4" />
                <span className="hidden md:inline">{signingOut ? "Logging out…" : "Log out"}</span>
                <span className="sr-only md:hidden">Log out</span>
              </Button>
            </>
          ) : signedIn === false ? (
            <>
              <Link to="/auth" className={linkCls}>
                Log in
              </Link>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Sign up &amp; link bank
              </Link>
            </>
          ) : (
            <span
              aria-hidden="true"
              className="inline-block h-11 w-28 animate-pulse rounded-xl bg-muted"
            />
          )}
        </nav>
      </div>
