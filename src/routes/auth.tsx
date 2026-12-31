import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { mode: "signin" | "recover" } => ({
    mode: search["mode"] === "recover" ? "recover" : "signin",
  }),
  beforeLoad: ({ search }) => {
    const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    throw redirect({
      to: "/login",
      search: { mode: search.mode },
      ...(hash ? { hash } : {}),
      replace: true,
    });
  },
});
