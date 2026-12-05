import { createFileRoute, Link } from "@tanstack/react-router";
import { MessageCircle, ShieldAlert, Target, Wallet } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MoneyMate — Know What's Safe to Spend in 5 Seconds" },
      { name: "description", content: "A judgment-free AI money coach for college students. Text your money. Skip the spreadsheets." },
      { property: "og:title", content: "MoneyMate — Know What's Safe to Spend in 5 Seconds" },
      { property: "og:description", content: "A judgment-free AI money coach for college students. Text your money. Skip the spreadsheets." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  { icon: Wallet, title: "One big number", text: "Your balance minus upcoming bills. That's what's actually safe to spend." },
  { icon: MessageCircle, title: "Ask like you'd text a friend", text: "\u201cCan I afford pizza tonight?\u201d Get an honest, judgment-free answer." },
  { icon: ShieldAlert, title: "Watch out! warnings", text: "A heads-up before rent hits or your balance gets close to zero." },
  { icon: Target, title: "Mini savings goals", text: "Small, reachable goals with progress you can actually see." },
];

function Landing() {
  return (
    <main className="mx-auto max-w-5xl px-5 pb-24">
      <section className="grid items-center gap-10 py-10 md:grid-cols-[1.2fr_1fr] md:py-16">
        <div>
          <p className="mb-4 inline-block rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
            For college students
          </p>
          <h1 className="text-5xl font-extrabold leading-[1.05] sm:text-6xl">
            Know what's safe to spend in <span className="text-primary underline decoration-lime decoration-8 underline-offset-4">5 seconds</span>.
          </h1>
          <p className="mt-5 max-w-lg text-lg text-muted-foreground">
            MoneyMate is your judgment-free money buddy. Text your money. Skip the spreadsheets.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/auth" search={{ mode: "signup" }} className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90">
              Get started free
            </Link>
            <Link to="/auth" className="rounded-full border border-border bg-card px-6 py-3 font-semibold hover:bg-secondary">
              Log in
            </Link>
          </div>
        </div>
        <div className="relative overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground">
          <div className="absolute -right-12 -top-12 size-40 rounded-full bg-lime" aria-hidden />
          <p className="relative text-sm uppercase tracking-widest opacity-80">Safe to spend</p>
          <p className="relative font-display text-6xl font-extrabold">$32.40</p>
          <p className="relative mt-3 opacity-90">$557.40 in the bank · $525 in bills coming up</p>
          <div className="relative mt-6 rounded-2xl bg-card p-4 text-card-foreground">
            <p className="text-sm text-muted-foreground">You asked</p>
            <p className="font-medium">Can I afford a $25 pizza tonight?</p>
            <p className="mt-2 text-sm">It fits, but you'd only have $7.40 left until payday. Maybe split it with a roommate? 🍕</p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-3xl border border-border bg-card p-6">
            <f.icon className="size-6 text-primary" />
            <h2 className="mt-3 text-xl font-bold">{f.title}</h2>
            <p className="mt-1 text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
