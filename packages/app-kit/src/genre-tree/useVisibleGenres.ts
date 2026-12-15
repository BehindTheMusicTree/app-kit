"use client";

import { useMemo } from "react";
import type { GrowResponseSelectionCount, GrowResponseSelectionTree, GrowResponseSelectionTreeEdge } from "@behindthemusictree/grow-api";
import { toArtistUuid } from "./schemas/ids";
import { useGenreSelectionTree, useGroupedGenreSelectionCounts, type GenreSelectionQueryOptions } from "./useGenreSelection";

export interface UseVisibleGenresOptions extends GenreSelectionQueryOptions {
  artistUuid?: string | null;
}

export function getArtistGenreFocus(counts: readonly GrowResponseSelectionCount[], edges: readonly GrowResponseSelectionTreeEdge[]): ReadonlySet<string> {
  const parentsByChild = new Map<string, string[]>();
  for (const { childId, parentId } of edges) {
    const parents = parentsByChild.get(childId);
    if (parents) parents.push(parentId);
    else parentsByChild.set(childId, [parentId]);
  }
  const pending = counts.flatMap(({ genreId, catalogueCount }) => genreId !== null && catalogueCount > 0 ? [genreId] : []);
  const focus = new Set<string>();
  while (pending.length) {
    const uuid = pending.pop()!;
    if (focus.has(uuid)) continue;
    focus.add(uuid);
    for (const parent of parentsByChild.get(uuid) ?? []) pending.push(parent);
  }
  return focus;
}

const emptyTree: Pick<GrowResponseSelectionTree, "nodes" | "edges"> = { nodes: [], edges: [] };

export function useVisibleGenres({ artistUuid = null, ...options }: UseVisibleGenresOptions) {
  const artist = toArtistUuid(artistUuid);
  const tree = useGenreSelectionTree(options);
  const revision = tree.data?.revision ?? null;
  const { nodes, edges } = tree.data ?? emptyTree;
  const counts = useGroupedGenreSelectionCounts(options, artist, revision);
  const results = counts.data?.results;
  const countsByGenreId = useMemo(() => new Map(results?.map((row) => [row.genreId, row])), [results]);
  const focusUuids = useMemo(() => artist && results ? getArtistGenreFocus(results, edges) : undefined, [artist, results, edges]);
  return {
    nodes, edges, revision, countsByGenreId, focusUuids,
    isLoading: tree.isLoading,
    // Failed counts leave the tree unfiltered, so they must surface as an error too.
    isError: (tree.isError && !tree.data) || (artist !== null && counts.isError && !counts.data),
    isFetching: tree.isFetching || counts.isFetching,
    refetch: tree.refetch,
  };
}
