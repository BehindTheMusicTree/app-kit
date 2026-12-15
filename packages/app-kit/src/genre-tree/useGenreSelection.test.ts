import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GenreUuidSchema } from "./schemas/ids";
import { useGenreSelectionCounts, useGenreSelectionTree, useGroupedGenreSelectionCounts } from "./useGenreSelection";

type QueryContext = { signal: AbortSignal };
const { fetch, session, treeQuery, playbackQuery } = vi.hoisted(() => ({
  fetch: vi.fn(),
  treeQuery: vi.fn<(options: { enabled: boolean; queryFn: (ctx: QueryContext) => unknown }) => void>(),
  playbackQuery: vi.fn<(options: { enabled: boolean; queryFn: (request: ReturnType<typeof vi.fn>, ctx: QueryContext) => unknown }) => void>(),
  session: { sessionRestored: false, session: { accessToken: "token" } },
}));
vi.mock("../auth/SessionContext", () => ({ useSession: () => session }));
vi.mock("../transport/useFetchWrapper", () => ({ useFetchWrapper: () => ({ fetch }) }));
vi.mock("../transport/lib/use-query-with-parse", () => ({ useQueryWithParse: treeQuery }));
vi.mock("../transport/lib/use-playback-query", () => ({ usePlaybackQuery: playbackQuery }));

const options = { scope: "reference" as const, getBackendBaseUrl: () => "https://grow.test" };
const genre = GenreUuidSchema.parse("33333333-3333-4333-8333-333333333333");
const artist = "11111111-1111-4111-8111-111111111111";
const context = { signal: new AbortController().signal };

it("gates personal trees on session restoration and requests the genre tree", () => {
  const { rerender } = renderHook(() => useGenreSelectionTree({ ...options, scope: "me" }));
  expect(treeQuery.mock.lastCall?.[0].enabled).toBe(false);
  session.sessionRestored = true;
  rerender();
  const tree = treeQuery.mock.lastCall![0];
  expect(tree.enabled).toBe(true);
  tree.queryFn(context);
  expect(fetch).toHaveBeenCalledWith("genres/tree/", true, true, context);
});

it("requests selection counts with genre filters and grouped counts only after a tree revision", () => {
  renderHook(() => [
    useGenreSelectionCounts(options, null),
    useGroupedGenreSelectionCounts(options, artist, null),
    useGenreSelectionCounts(options, { genre, artistUuid: artist, selection: { coverage: "genreAndSubgenres", subgenres: "all" } }),
    useGroupedGenreSelectionCounts(options, artist, "r1"),
  ]);
  expect(playbackQuery.mock.calls.map(([query]) => query.enabled)).toEqual([false, false, true, true]);
  for (const [query] of playbackQuery.mock.calls.slice(2)) query.queryFn(fetch, context);
  expect(fetch).toHaveBeenCalledWith("genres/selection-counts/", true, false, context, {
    genre, artist, coverage: "genre_and_subgenres", subgenres: "all",
  });
  expect(fetch).toHaveBeenCalledWith("genres/selection-counts/grouped/", true, false, context, { artist });
});
