import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountForm, useAccount } from "@/components/app/AccountControls";
import { AccessStatusCard, AuthShell, Splash } from "@/components/app/AccessGate";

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
  if (loading) return <Splash />;
  if (mode !== "recover" && user && access?.status === "approved")
    return <Navigate to="/" replace />;
  if (mode !== "recover" && user)
    return (
      <AuthShell>
        <AccessStatusCard />
      </AuthShell>
    );

  return (
    <AuthShell>
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-foreground">
          {mode === "recover" ? "Set a new password" : "Sign in to your account"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Access your AIN company documents workspace.
        </p>
      </div>
      <AccountForm recovery={mode === "recover"} returnPath="/login" />
    </AuthShell>
  );
}
