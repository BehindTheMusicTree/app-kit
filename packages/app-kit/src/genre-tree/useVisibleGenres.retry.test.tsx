import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useVisibleGenres } from "./useVisibleGenres";

const { tree, counts } = vi.hoisted(() => ({ tree: vi.fn(), counts: vi.fn() }));
vi.mock("../auth/SessionContext", () => ({ useSession: () => ({ sessionRestored: true }) }));
vi.mock("../transport/useFetchWrapper", () => ({ useFetchWrapper: () => ({ fetch: tree }) }));
vi.mock("../transport/PlaybackContext", () => ({ usePlaybackContext: () => ({ ready: true, key: "FR" }) }));
vi.mock("../transport/usePlaybackFetch", () => ({ usePlaybackFetch: () => ({ fetchBound: counts }) }));

it("waits for the recovered tree revision before loading artist counts on retry", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const requests: string[] = [];
  tree.mockRejectedValueOnce(new Error("Tree unavailable")).mockImplementationOnce(async () => {
    requests.push("tree");
    return { revision: "33333333-3333-4333-8333-333333333333", nodes: [], edges: [] };
  });
  counts.mockImplementation(async () => {
    requests.push("counts");
    return { results: [] };
  });
  const { result } = renderHook(() => useVisibleGenres({
    scope: "reference", artistUuid: "11111111-1111-4111-8111-111111111111", getBackendBaseUrl: () => "https://grow.test",
  }), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.focusUuids).toEqual(new Set()));
  expect(requests).toEqual(["tree", "counts"]);
});
