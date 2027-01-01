import { useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { Clock, FileText, Loader2, ShieldCheck, ShieldX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount, useSignOut } from "./AccountControls";
import logo from "@/assets/ain-logo.png.asset.json";
import type { MemberStatus } from "@/lib/workspace-access";

const OPEN_PATHS = ["/login", "/auth", "/ain-control-access"];
const MIN_SPLASH_DURATION_MS = 2500;

export function useMinimumSplash(isLoading: boolean) {
  const [showSplash, setShowSplash] = useState(isLoading);
  const startedAt = useRef<number | null>(isLoading ? performance.now() : null);

  useEffect(() => {
    if (isLoading) {
      startedAt.current ??= performance.now();
      return;
    }

    if (startedAt.current === null) return;

    const remaining = Math.max(0, MIN_SPLASH_DURATION_MS - (performance.now() - startedAt.current));
    const timeout = window.setTimeout(() => {
      startedAt.current = null;
      setShowSplash(false);
    }, remaining);

    return () => window.clearTimeout(timeout);
  }, [isLoading]);

  return isLoading || showSplash;
}

export function AuthShell({
  children,
  cardClassName,
}: {
  children: ReactNode;
  cardClassName?: string;
}) {
  return (
    <main className="min-h-screen bg-surface md:grid md:grid-cols-[minmax(0,1.05fr)_minmax(24rem,0.95fr)]">
      <aside className="relative hidden min-h-screen overflow-hidden bg-hero px-10 py-10 text-primary-foreground md:flex md:flex-col xl:px-16">
        <div
          className="pointer-events-none absolute -right-36 -top-32 h-[34rem] w-[34rem] rounded-full border border-white/10"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-16 top-12 h-[25rem] w-[25rem] rounded-full border border-white/10"
          aria-hidden
        />
        <div className="relative z-10 flex flex-col items-start gap-4 text-left">
          <img
            src={logo.url}
            alt="AIN General Trading LLC"
            className="block h-auto max-h-40 w-80 object-contain drop-shadow-[0_8px_20px_oklch(0_0_0_/_0.25)]"
          />
          <span className="leading-tight">
            <span className="block text-lg font-bold tracking-wide">AIN GENERAL TRADING LLC</span>
            <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.22em] text-brand">
              Documents Studio
            </span>
          </span>
        </div>
        <div className="relative my-auto max-w-xl py-16">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" /> SECURE COMPANY WORKSPACE
          </span>
          <h1 className="max-w-lg text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Your business documents, <span className="text-brand">all in one place.</span>
          </h1>
          <p className="mt-5 max-w-md text-sm leading-6 text-white/70">
            Create and manage quotations, delivery notes and tax invoices on your company
            letterhead.
          </p>
          <div className="mt-9 grid max-w-md gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
              <FileText className="h-4 w-4 text-brand" />
              <span className="text-xs text-white/80">Consistent branded PDFs</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
              <Users className="h-4 w-4 text-brand" />
              <span className="text-xs text-white/80">Shared team workspace</span>
            </div>
          </div>
        </div>
        <p className="relative text-xs text-white/45">
          © {new Date().getFullYear()} AIN General Trading LLC
        </p>
      </aside>
      <section className="relative flex min-h-screen items-center justify-center px-4 py-8 sm:px-8 md:px-8">
        <div className="absolute inset-x-0 top-0 h-1 bg-brand-gradient md:hidden" aria-hidden />
        <div className="w-full max-w-md">
          <div className="mb-8 flex flex-col items-center justify-center gap-3 text-center md:hidden">
            <img
              src={logo.url}
              alt="AIN General Trading LLC"
              className="mx-auto block h-auto max-h-32 w-64 object-contain"
            />
            <span className="leading-tight">
              <span className="block text-sm font-bold tracking-wide text-primary">
                AIN GENERAL TRADING LLC
              </span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Documents Studio
              </span>
            </span>
          </div>
          <div
            className={`relative overflow-hidden rounded-2xl border bg-card p-6 shadow-lift sm:p-9 ${cardClassName ?? ""}`}
          >
            <div className="absolute inset-x-0 top-0 h-1 bg-brand-gradient" aria-hidden />
            {children}
          </div>
          <p className="mt-5 text-center text-xs text-muted-foreground md:hidden">
            © {new Date().getFullYear()} AIN General Trading LLC
          </p>
        </div>
      </section>
    </main>
  );
}

export function Splash() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading AIN General Trading workspace"
      className="splash-screen relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-8 text-primary-foreground sm:px-6"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <span className="absolute -left-28 -top-28 h-80 w-80 rounded-full bg-brand/10 blur-3xl" />
        <span className="absolute -bottom-40 -right-32 h-[28rem] w-[28rem] rounded-full bg-white/5 blur-3xl" />
        <span
          className="splash-particle left-[12%] top-[20%] h-2 w-2"
          style={{ animationDelay: "-1s" }}
        />
        <span
          className="splash-particle left-[23%] top-[73%] h-1.5 w-1.5"
          style={{ animationDelay: "-4s" }}
        />
        <span
          className="splash-particle left-[38%] top-[13%] h-1.5 w-1.5"
          style={{ animationDelay: "-2s" }}
        />
        <span
          className="splash-particle left-[76%] top-[19%] h-2 w-2"
          style={{ animationDelay: "-5s" }}
        />
        <span
          className="splash-particle left-[85%] top-[64%] h-1.5 w-1.5"
          style={{ animationDelay: "-3s" }}
        />
        <span
          className="splash-particle left-[64%] top-[82%] h-2 w-2"
          style={{ animationDelay: "-6s" }}
        />
        <span
          className="splash-particle left-[8%] top-[51%] h-1.5 w-1.5"
          style={{ animationDelay: "-2.5s" }}
        />
      </div>
      <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        <div
          className="relative mx-auto mb-7 flex h-44 w-44 items-center justify-center"
          aria-hidden
        >
          <span className="absolute inset-0 rounded-full border border-white/15" />
          <span className="splash-spinner absolute inset-0 rounded-full" />
          <span className="absolute inset-3 rounded-full border border-white/10" />
          <span className="splash-logo-glow absolute inset-8 rounded-full" />
          <span className="relative flex h-40 w-40 items-center justify-center">
            <img
              src={logo.url}
              alt=""
              className="w-full object-contain drop-shadow-[0_4px_16px_oklch(0_0_0_/_0.35)]"
            />
          </span>
        </div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-brand">
          AIN General Trading LLC
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white">
          Preparing your workspace
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-white/65">
          Your documents and reports will be ready in a moment.
        </p>
        <div className="mt-7 flex items-center justify-center gap-1.5" aria-hidden>
          <span className="splash-loading-dot" />
          <span className="splash-loading-dot [animation-delay:160ms]" />
          <span className="splash-loading-dot [animation-delay:320ms]" />
        </div>
        <p className="mt-4 text-[10px] font-medium uppercase tracking-[0.18em] text-white/45">
          Secure company workspace
        </p>
      </div>
    </div>
  );
}

const STATUS_COPY: Record<Exclude<MemberStatus, "approved">, { title: string; body: string }> = {
  pending: {
    title: "Waiting for approval",
    body: "Your access request has been sent to the owner. You can use the app as soon as it is approved.",
  },
  rejected: {
    title: "Access request declined",
    body: "The owner has declined this access request. Contact the owner if you think this is a mistake.",
  },
  revoked: {
    title: "Access removed",
    body: "The owner has removed this account’s access to company documents.",
  },
};

export function AccessStatusCard() {
  const { user, access, accessLoading, accessError, refreshAccess } = useAccount();
  const signOut = useSignOut();
  const status = access?.status ?? "pending";
  const copy = status === "approved" ? STATUS_COPY.pending : STATUS_COPY[status];
  const Icon = accessLoading ? Loader2 : status === "pending" ? Clock : ShieldX;
  return (
    <div className="space-y-4 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className={`h-6 w-6 ${accessLoading ? "animate-spin" : ""}`} />
      </span>
      <h1 className="text-xl font-semibold text-foreground">
        {accessLoading
          ? "Checking workspace access"
          : accessError
            ? "Could not check your access"
            : copy.title}
      </h1>
      <p className="text-sm text-muted-foreground">
        {accessLoading
          ? "Verifying your account. You can sign out to use another account."
          : accessError
            ? accessError.message
            : copy.body}
      </p>
      {user?.email && (
        <p className="text-xs text-muted-foreground">
          Signed in as <span className="font-medium text-foreground">{user.email}</span>
        </p>
      )}
      <div className="flex justify-center gap-2">
        {status === "pending" && !accessLoading && (
          <Button variant="outline" onClick={refreshAccess}>
            Check again
          </Button>
        )}
        <Button variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

export function AppGate({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (route) => route.location.pathname });
  const { user, loading, error, access, accessLoading } = useAccount();
  const showSplash = useMinimumSplash(loading || accessLoading);
  const approved = access?.status === "approved";

  if (OPEN_PATHS.includes(path) && !(user && approved)) return <Outlet />;
  if (showSplash) return <Splash />;
  if (error) {
    return (
      <AuthShell>
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      </AuthShell>
    );
  }
  if (!user) return <Navigate to="/login" search={{ mode: "signin" }} replace />;
  if (!approved)
    return (
      <AuthShell>
        <AccessStatusCard />
      </AuthShell>
    );
  return <>{children}</>;
}
