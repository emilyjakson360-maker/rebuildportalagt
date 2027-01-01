import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { createAppQueryClient } from "@/router";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches the detailed Profit & Loss page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/profitloss");

    expect(matches.at(-1)?.routeId).toBe("/profitloss");
  });

  it("matches the standalone PDF extractor page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/pdf-extractor");

    expect(matches.at(-1)?.routeId).toBe("/pdf-extractor");
  });

  it("matches the Supabase sign-in page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/login");

    expect(matches.at(-1)?.routeId).toBe("/login");
  });

  it("reuses cached data during navigation and fetches again with a fresh app session", async () => {
    const queryFn = vi.fn().mockResolvedValue(["loaded"]);
    const sessionQueryClient = createAppQueryClient();
    const query = { queryKey: ["documents"], queryFn };

    await sessionQueryClient.fetchQuery(query);
    await sessionQueryClient.fetchQuery(query);
    expect(queryFn).toHaveBeenCalledOnce();

    await createAppQueryClient().fetchQuery(query);
    expect(queryFn).toHaveBeenCalledTimes(2);
  });
});
