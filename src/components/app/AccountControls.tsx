import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { myWorkspaceAccess, type WorkspaceAccess } from "@/lib/workspace-access";

type AccountState = {
  user: User | null;
  loading: boolean;
  error: string | null;
  access: WorkspaceAccess | null;
  accessLoading: boolean;
  accessError: Error | null;
  refreshAccess: () => void;
  openSignIn: () => void;
};

const AccountContext = createContext<AccountState>({
  user: null,
  loading: true,
  error: null,
  access: null,
  accessLoading: false,
  accessError: null,
  refreshAccess: () => {},
  openSignIn: () => {},
});

export const useAccount = () => useContext(AccountContext);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const accessQuery = useQuery({
    queryKey: ["workspace-access", user?.id],
    queryFn: myWorkspaceAccess,
    enabled: !!user,
    retry: false,
  });

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (_event === "INITIAL_SESSION") return;
      setUser(session?.user ?? null);
      setLoading(false);
      setError(null);
      queryClient.removeQueries({ queryKey: ["documents"] });
      queryClient.removeQueries({ queryKey: ["document"] });
      queryClient.removeQueries({ queryKey: ["cloud-history"] });
      queryClient.removeQueries({ queryKey: ["next-cloud-number"] });
      queryClient.removeQueries({ queryKey: ["profit-loss-records"] });
      queryClient.removeQueries({ queryKey: ["workspace-members"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace-access"] });
    });

    void (async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const session = data.session;
        if (!session) {
          if (active) {
            setUser(null);
            setLoading(false);
          }
          return;
        }

        const { data: userData, error: userError } = await supabase.auth.getUser(
          session.access_token,
        );
        if (!active) return;
        if (userError?.status === 401 || userError?.status === 403) {
          const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
          if (signOutError) setError(signOutError.message);
          setUser(null);
        } else if (userError) {
          setUser(session.user);
          setError(userError.message);
        } else {
          setUser(userData.user);
        }
        setLoading(false);
      } catch (sessionError: unknown) {
        if (!active) return;
        setError(sessionError instanceof Error ? sessionError.message : String(sessionError));
        setLoading(false);
      }
    })();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  return (
    <AccountContext.Provider
      value={{
        user,
        loading,
        error,
        access: user ? (accessQuery.data ?? null) : null,
        accessLoading: !!user && accessQuery.isLoading,
        accessError: accessQuery.error,
        refreshAccess: () => {
          void accessQuery.refetch();
        },
        openSignIn: () => {
          void navigate({ to: "/login", search: { mode: "signin" } });
        },
      }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError) {
      toast.error(sessionError.message);
      return;
    }
    if (session) {
      toast.error(error?.message ?? "Could not clear the local session.");
      return;
    }
    queryClient.clear();
    void navigate({ to: "/login", search: { mode: "signin" }, replace: true });
    if (error)
      toast.info(
        "Signed out on this device. Supabase could not revoke the remote session while offline.",
      );
  };
}

export function AccountControls() {
  const { user, loading, openSignIn } = useAccount();
  const signOut = useSignOut();

  return (
    <div className="ml-auto shrink-0">
      {user ? (
        <Button
          variant="ghost"
          size="sm"
          title={user.email ?? undefined}
          onClick={() => void signOut()}
          className="h-9 rounded-xl border border-white/15 bg-white/5 px-3 text-white hover:bg-white/10 hover:text-white focus-visible:ring-brand"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={openSignIn}
          className="h-9 rounded-xl border-white/30 bg-white/10 px-3 text-white hover:bg-white/20 hover:text-white focus-visible:ring-brand"
        >
          <LogIn className="h-4 w-4" /> Sign in
        </Button>
      )}
    </div>
  );
}

export function AccountForm({
  recovery = false,
  returnPath = "/",
}: {
  recovery?: boolean;
  returnPath?: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset" | "recover">(
    recovery ? "recover" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result =
        mode === "signin"
          ? await supabase.auth.signInWithPassword({ email, password })
          : mode === "signup"
            ? await supabase.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: `${window.location.origin}${returnPath}` },
              })
            : mode === "reset"
              ? await supabase.auth.resetPasswordForEmail(email, {
                  redirectTo: `${window.location.origin}/login?mode=recover`,
                })
              : await supabase.auth.updateUser({ password });
      if (result.error) throw result.error;
      if (mode === "signup") {
        setPassword("");
        setMessage(
          "Check your email to confirm your account. The workspace owner must approve your access request.",
        );
      } else if (mode === "reset") setMessage("Check your email for a password reset link.");
      else if (mode === "recover") {
        setMessage("Password updated. You can now sign in.");
        setMode("signin");
      } else {
        toast.success("Signed in.");
      }
    } catch (submitError) {
      if (
        mode === "recover" &&
        submitError instanceof Error &&
        /auth session missing/i.test(submitError.message)
      ) {
        setPassword("");
        setMode("reset");
        setMessage(
          "This reset link is expired, already used, or did not open a recovery session. Enter your email to request a new reset link.",
        );
        return;
      }
      setMessage(
        submitError instanceof Error
          ? submitError.message
          : "Authentication failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-5">
        {mode !== "recover" && (
          <label className="block space-y-2 text-sm font-medium text-foreground">
            Email
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 rounded-lg border-border/80 bg-surface px-4 shadow-sm focus-visible:bg-background"
            />
          </label>
        )}
        {mode !== "reset" && (
          <label className="block space-y-2 text-sm font-medium text-foreground">
            {mode === "recover" ? "New password" : "Password"}
            <Input
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-12 rounded-lg border-border/80 bg-surface px-4 shadow-sm focus-visible:bg-background"
            />
          </label>
        )}
        <Button
          type="submit"
          className="h-12 w-full rounded-lg text-sm font-semibold shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg"
          disabled={busy}
        >
          {busy
            ? "Please wait…"
            : mode === "signin"
              ? "Sign in"
              : mode === "signup"
                ? "Create account"
                : mode === "reset"
                  ? "Send reset link"
                  : "Update password"}
        </Button>
      </form>
      {message && (
        <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {mode !== "recover" && (
        <div className="flex flex-wrap justify-between gap-2 border-t border-border/70 pt-4">
          <Button
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
          >
            {mode === "signup" ? "Already have an account? Sign in" : "Create account"}
          </Button>
          <Button
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => setMode(mode === "reset" ? "signin" : "reset")}
          >
            {mode === "reset" ? "Back to sign in" : "Forgot password?"}
          </Button>
        </div>
      )}
    </div>
  );
}
