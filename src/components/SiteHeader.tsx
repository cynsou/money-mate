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

  const linkCls = "rounded-full px-1.5 py-2 text-xs font-medium sm:px-4 sm:text-sm text-muted-foreground transition-colors hover:text-foreground";
  const active = { className: "bg-secondary text-secondary-foreground" };
  return (
    <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-5">
      <Link to={signedIn ? "/dashboard" : "/"} className="flex shrink-0 items-center gap-2">
        <img src="/favicon.svg" alt="" width={32} height={32} className="size-8" />
        <span className="hidden font-display text-xl font-extrabold tracking-tight min-[380px]:inline">MoneyMate</span>
      </Link>
      <nav className="flex flex-wrap items-center gap-1" aria-label="Main navigation">
        {signedIn ? (
          <>
            <Link to="/dashboard" className={linkCls} activeProps={active}>Home</Link>
            <Link to="/transactions" search={{ period: "30", page: 1 }} className={linkCls} activeProps={active}>Transactions</Link>
            <Link to="/coach" className={linkCls} activeProps={active}>
              <span className="hidden sm:inline">Ask MoneyMate</span><span className="sm:hidden">Coach</span>
            </Link>
            <Link to="/settings" className={linkCls} activeProps={active}>Settings</Link>
            <Button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              className="ml-1 flex items-center gap-1.5 rounded-full border border-danger-soft-border bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-soft-foreground transition-colors hover:bg-danger-soft-hover disabled:opacity-60"
            >
              <LogOut className="size-4" />
              <span className="hidden md:inline">{signingOut ? "Logging out…" : "Log out"}</span>
              <span className="sr-only md:hidden">Log out</span>
            </Button>
          </>
        ) : signedIn === false ? (
          <Link to="/auth" className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground">Log in</Link>
        ) : null}
      </nav>
    </header>
  );
}
