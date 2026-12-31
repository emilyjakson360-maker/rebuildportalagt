import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useProfitLossRecords } from "./profit-loss-queries";

const mocks = vi.hoisted(() => ({
  account: { user: { id: "owner" } as { id: string } | null },
  list: vi.fn(),
}));
vi.mock("@/components/app/AccountControls", () => ({ useAccount: () => mocks.account }));
vi.mock("./profit-loss-cloud", () => ({
  listProfitLossRecords: mocks.list,
  createProfitLossRecord: vi.fn(),
  updateProfitLossRecord: vi.fn(),
  deleteProfitLossRecord: vi.fn(),
}));
afterEach(() => {
  mocks.account = { user: { id: "owner" } };
  cleanup();
  vi.clearAllMocks();
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useProfitLossRecords(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("financial dashboard data", () => {
  it("loads shared financial records for a signed-in user", async () => {
    const shared = [{ id: "finance-1", invoice_amount: 1000, costs: [500, 200, 100] }];
    mocks.list.mockResolvedValue(shared);
    const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(shared));
    expect(mocks.list).toHaveBeenCalledOnce();
  });

  it("does not fetch financial records without a signed-in user", () => {
    mocks.account = { user: null };
    const { result } = mount();
    expect(result.current.fetchStatus).toBe("idle");
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
