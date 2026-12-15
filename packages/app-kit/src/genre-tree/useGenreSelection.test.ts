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

it("requests the reference genre tree without a session", () => {
  session.sessionRestored = false;
  renderHook(() => useGenreSelectionTree(options));
  const tree = treeQuery.mock.lastCall![0];
  expect(tree.enabled).toBe(true);
  tree.queryFn(context);
  expect(fetch).toHaveBeenCalledWith("genres/tree/", true, false, context);
});

it("refuses a forced personal scope before any request, even with a session", () => {
  session.sessionRestored = true;
  treeQuery.mockClear();
  playbackQuery.mockClear();
  fetch.mockClear();
  const personal = { ...options, scope: "me" as const };
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGenreSelectionTree(personal))).toThrow(/reference scope/);
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGenreSelectionCounts(personal, null))).toThrow(/reference scope/);
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGroupedGenreSelectionCounts(personal, artist, "r1"))).toThrow(/reference scope/);
  expect(treeQuery).not.toHaveBeenCalled();
  expect(playbackQuery).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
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
