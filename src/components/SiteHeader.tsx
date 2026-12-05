import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function SiteHeader() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  const linkCls = "rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground";
  const active = { className: "bg-secondary text-secondary-foreground" };
  return (
    <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-5">
      <Link to={signedIn ? "/dashboard" : "/"} className="flex items-center gap-2">
        <img src="/favicon.svg" alt="" width={32} height={32} className="size-8" />
        <span className="font-display text-xl font-extrabold tracking-tight">MoneyMate</span>
      </Link>
      <nav className="flex items-center gap-1">
        {signedIn ? (
          <>
            <Link to="/dashboard" className={linkCls} activeProps={active}>Home</Link>
            <Link to="/coach" className={linkCls} activeProps={active}>Ask MoneyMate</Link>
            <Link to="/settings" className={linkCls} activeProps={active}>Settings</Link>
          </>
        ) : signedIn === false ? (
          <Link to="/auth" className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground">Log in</Link>
        ) : null}
      </nav>
    </header>
  );
}
