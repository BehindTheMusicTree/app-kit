"use client";

import {
  zV1GenresTreeRetrieveResponse,
  zV1GenresSelectionCountsRetrieveResponse,
  zV1GenresSelectionCountsGroupedRetrieveResponse,
  type GrowResponseSelectionTree,
  type GrowResponseSelectionTreeNode,
  type GrowResponseSelectionTreeEdge,
  type GrowResponseSelectionCount,
  type GrowResponseGroupedSelectionCount,
} from "@behindthemusictree/grow-api";
import type { UseQueryResult } from "@tanstack/react-query";
import { useFetchWrapper } from "../transport/useFetchWrapper";
import { usePlaybackQuery } from "../transport/lib/use-playback-query";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { genreEndpoints } from "./api/genres/endpoints";
import { genreSelectionQueryKeys } from "./api/genres/queryKeys";
import { genreSelectionParams, type GenreSelection } from "./lib/genre-selection";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";

export type GenreSelectionNode = GrowResponseSelectionTreeNode;
export type GenreSelectionEdge = GrowResponseSelectionTreeEdge;
export type GenreSelectionCount = GrowResponseSelectionCount;

export interface GenreSelectionQueryOptions {
  scope: GenreScope;
  getBackendBaseUrl: () => string;
}

export function useGenreSelectionTree({ scope, getBackendBaseUrl }: GenreSelectionQueryOptions): UseQueryResult<GrowResponseSelectionTree, Error> {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  return useQueryWithParse({
    queryKey: genreSelectionQueryKeys.tree(scope, getBackendBaseUrl()),
    queryFn: ({ signal }) => fetch(genreEndpoints.tree(), true, false, { signal }),
    schema: zV1GenresTreeRetrieveResponse,
    context: "useGenreSelectionTree",
    enabled: true,
  });
}

export function useGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  selection: GenreSelection | null,
): UseQueryResult<GrowResponseSelectionCount, Error> {
  assertReferenceScope(scope);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: genreSelectionQueryKeys.counts(scope, getBackendBaseUrl(), selection),
    queryFn: (fetchBound, { signal }) => {
      if (!selection) throw new Error("Missing genre selection");
      return fetchBound(genreEndpoints.selectionCounts(), true, false, { signal }, genreSelectionParams(selection));
    },
    schema: zV1GenresSelectionCountsRetrieveResponse,
    context: "useGenreSelectionCounts",
    enabled: selection !== null,
  });
}

export function useGroupedGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  artistUuid: string | null,
  revision: string | null,
): UseQueryResult<GrowResponseGroupedSelectionCount, Error> {
  assertReferenceScope(scope);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: [...genreSelectionQueryKeys.groupedCounts(scope, getBackendBaseUrl(), artistUuid), revision],
    queryFn: (fetchBound, { signal }) => fetchBound(
      genreEndpoints.groupedSelectionCounts(), true, false, { signal }, artistUuid ? { artist: artistUuid } : undefined,
    ),
    schema: zV1GenresSelectionCountsGroupedRetrieveResponse,
    context: "useGroupedGenreSelectionCounts",
    enabled: revision !== null,
  });
}
