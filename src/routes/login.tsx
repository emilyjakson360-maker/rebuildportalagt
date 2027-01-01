import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountForm, useAccount } from "@/components/app/AccountControls";
import { AccessStatusCard, AuthShell, Splash } from "@/components/app/AccessGate";
import { useMinimumSplash } from "@/hooks/use-minimum-splash";

export const Route = createFileRoute("/login")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { mode: "signin" | "recover" } => ({
    mode: search["mode"] === "recover" ? "recover" : "signin",
  }),
  head: () => ({ meta: [{ title: "Sign in — AIN Documents Studio" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { mode } = Route.useSearch();
  const { user, loading, access } = useAccount();
  const showSplash = useMinimumSplash(loading);
  if (showSplash) return <Splash />;
  if (mode !== "recover" && user && access?.status === "approved")
    return <Navigate to="/" replace />;
  if (mode !== "recover" && user)
    return (
      <AuthShell>
        <AccessStatusCard />
      </AuthShell>
    );

  return (
    <AuthShell cardClassName="flex min-h-[430px] flex-col justify-center py-10 sm:py-14">
      <div className="mb-8">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Secure company workspace
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {mode === "recover" ? "Set a new password" : "Sign in to your account"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Access your AIN company documents workspace.
        </p>
      </div>
      <AccountForm recovery={mode === "recover"} returnPath="/login" />
    </AuthShell>
  );
}
