"use client";

import {
  zV1GenresTreeRetrieveResponse,
  zV1GenresSelectionCountsRetrieveResponse,
  zV1GenresSelectionCountsGroupedRetrieveResponse,
  type GrowResponseSelectionTree,
  type GrowResponseSelectionCount,
  type GrowResponseGroupedSelectionCount,
} from "@behindthemusictree/grow-api";
import type { UseQueryResult } from "@tanstack/react-query";
import { useSession } from "../auth/SessionContext";
import type { Scope } from "../transport/lib/scope";
import { useFetchWrapper } from "../transport/useFetchWrapper";
import { usePlaybackQuery } from "../transport/lib/use-playback-query";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { genreEndpoints } from "./api/genres/endpoints";
import { genreSelectionQueryKeys } from "./api/genres/queryKeys";
import { genreSelectionParams, type GenreSelection } from "./lib/genre-selection";

export interface GenreSelectionQueryOptions {
  scope: Scope;
  getBackendBaseUrl: () => string;
}

function useSelectionEnabled(scope: Scope) {
  const { session, sessionRestored } = useSession();
  return scope === "reference" || (sessionRestored && !!session?.accessToken);
}

export function useGenreSelectionTree({ scope, getBackendBaseUrl }: GenreSelectionQueryOptions): UseQueryResult<GrowResponseSelectionTree, Error> {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  return useQueryWithParse({
    queryKey: genreSelectionQueryKeys.tree(scope, getBackendBaseUrl()),
    queryFn: ({ signal }) => fetch(genreEndpoints.tree(), true, scope === "me", { signal }),
    schema: zV1GenresTreeRetrieveResponse,
    context: "useGenreSelectionTree",
    enabled: useSelectionEnabled(scope),
  });
}

export function useGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  selection: GenreSelection | null,
): UseQueryResult<GrowResponseSelectionCount, Error> {
  const enabled = useSelectionEnabled(scope);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: genreSelectionQueryKeys.counts(scope, getBackendBaseUrl(), selection),
    queryFn: (fetchBound, { signal }) => {
      if (!selection) throw new Error("Missing genre selection");
      return fetchBound(genreEndpoints.selectionCounts(), true, scope === "me", { signal }, genreSelectionParams(selection));
    },
    schema: zV1GenresSelectionCountsRetrieveResponse,
    context: "useGenreSelectionCounts",
    enabled: enabled && selection !== null,
  });
}

export function useGroupedGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  artistUuid: string | null,
  revision: string | null,
): UseQueryResult<GrowResponseGroupedSelectionCount, Error> {
  const enabled = useSelectionEnabled(scope);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: [...genreSelectionQueryKeys.groupedCounts(scope, getBackendBaseUrl(), artistUuid), revision],
    queryFn: (fetchBound, { signal }) => fetchBound(
      genreEndpoints.groupedSelectionCounts(), true, scope === "me", { signal }, artistUuid ? { artist: artistUuid } : undefined,
    ),
    schema: zV1GenresSelectionCountsGroupedRetrieveResponse,
    context: "useGroupedGenreSelectionCounts",
    enabled: enabled && revision !== null,
  });
}
