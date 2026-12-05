import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

function AuthLoadingShell() {
  return (
    <main
      id="main-content"
      aria-busy="true"
      aria-live="polite"
      className="mx-auto max-w-5xl px-5 py-10"
    >
      <p className="sr-only">Loading your MoneyMate ledger…</p>
      <div className="h-44 animate-pulse rounded-2xl border border-border bg-card p-6" />
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="h-52 animate-pulse rounded-2xl border border-border bg-card p-6" />
        <div className="h-52 animate-pulse rounded-2xl border border-border bg-card p-6" />
      </div>
    </main>
  );
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  pendingComponent: AuthLoadingShell,
  component: () => <Outlet />,
});
