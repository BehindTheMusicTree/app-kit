"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Scope } from "../transport/lib/scope";
import { CriteriaPlaylistSimple } from "./schemas/criteria-playlist/simple";
import { GenreUuid } from "./schemas/ids";
import { CriteriaOverview } from "./schemas/criteria/overview";
import { usePrefetchGenreOverview } from "./useGenre";
import { useVisibleGenrePlaylists } from "./useVisibleGenrePlaylists";
import { hasMainstreamPopRoot } from "./lib/genre-playlist-helpers";

const HOVER_PREFETCH_DELAY_MS = 100;

export interface UseGenreTreeViewStateOptions<O extends CriteriaOverview = CriteriaOverview> {
  scope: Scope;
  getBackendBaseUrl: () => string;
  /** Projects this artist onto the tree (see `useVisibleGenrePlaylists`). */
  artistUuid?: string | null;
  /**
   * Entity selection is independent of the visible renderer nodes. It may be a raw URL value that names no
   * genre (malformed or missing); the detail panel shows it as not found.
   */
  selectedGenreUuid?: string | null;
  onSelectedGenreUuidChange?: (genreUuid: GenreUuid | null) => void;
  criteriaOverviewSchema?: z.ZodType<O, unknown>;
}

export interface UseGenreTreeViewStateResult {
  isLoading: boolean;
  /** The tree failed to load and nothing is cached. `genrePlaylists` is empty, which is not "no genres". */
  isError: boolean;
  refetch: () => void;
  /** True while the visible tree is being refreshed or re-projected; the previous tree stays in `genrePlaylists`. */
  isFetching: boolean;
  genrePlaylists: CriteriaPlaylistSimple[];
  /** The open artist's footprint; undefined without an artist. Nodes outside it are rendered muted. */
  focusUuids: ReadonlySet<string> | undefined;
  genrePlaylistByNodeId: Map<string, CriteriaPlaylistSimple>;
  /** Playlists the tree may show: unaccepted roots and criteria-less playlists are hidden. */
  visibleGenrePlaylists: CriteriaPlaylistSimple[];
  selectedGenreUuid: string | null;
  selectedNodeId: string | null;
  selectGenre: (genreUuid: GenreUuid | null) => void;
  selectedGenrePlaylist: CriteriaPlaylistSimple | undefined;
  selectNode: (node: { id: string } | null) => void;
  selectGenrePlaylist: (genrePlaylist: CriteriaPlaylistSimple) => void;
  clearSelection: () => void;
  /** False when the tree has no root named "Mainstream Pop"; the tree then cannot be rendered. */
  canShowPopCore: boolean;
  allowWheelRotation: boolean;
  toggleWheelRotation: () => void;
  /** Moves the genre under a new parent. */
  /** Prefetches the hovered genre's overview once the pointer has rested briefly. */
  onNodeHover: (node: { id: string }) => void;
}

export function useGenreTreeViewState<O extends CriteriaOverview = CriteriaOverview>({
  scope,
  getBackendBaseUrl,
  artistUuid,
  selectedGenreUuid: controlledSelectedGenreUuid,
  onSelectedGenreUuidChange,
  criteriaOverviewSchema,
}: UseGenreTreeViewStateOptions<O>): UseGenreTreeViewStateResult {
  const [allowWheelRotation, setAllowWheelRotation] = useState(false);
  const [internalSelectedGenreUuid, setInternalSelectedGenreUuid] = useState<GenreUuid | null>(null);

  const isSelectionControlled = controlledSelectedGenreUuid !== undefined;
  const selectedGenreUuid: string | null = isSelectionControlled ? controlledSelectedGenreUuid : internalSelectedGenreUuid;
  const selectGenre = useCallback(
    (nodeId: GenreUuid | null) => {
      if (!isSelectionControlled) setInternalSelectedGenreUuid(nodeId);
      onSelectedGenreUuidChange?.(nodeId);
    },
    [isSelectionControlled, onSelectedGenreUuidChange],
  );

  const { isLoading, isError, refetch, isFetching, genrePlaylists, focusUuids } = useVisibleGenrePlaylists({ scope, getBackendBaseUrl, artistUuid });

  const genrePlaylistByNodeId = useMemo(() => new Map<string, CriteriaPlaylistSimple>(genrePlaylists.map((gp) => [gp.uuid, gp])), [genrePlaylists]);

  const selectedGenrePlaylist = useMemo(
    () => genrePlaylists.find((gp) => gp.criteria?.uuid === selectedGenreUuid),
    [genrePlaylists, selectedGenreUuid],
  );
  const selectedNodeId = selectedGenrePlaylist?.uuid ?? null;
  const selectNode = useCallback((node: { id: string } | null) => {
    if (!node) selectGenre(null);
    else {
      const genreUuid = genrePlaylistByNodeId.get(node.id)?.criteria?.uuid;
      if (genreUuid) selectGenre(genreUuid);
    }
  }, [selectGenre, genrePlaylistByNodeId]);
  const clearSelection = useCallback(() => selectGenre(null), [selectGenre]);
  const selectGenrePlaylist = useCallback((playlist: CriteriaPlaylistSimple) => {
    if (playlist.criteria) selectGenre(playlist.criteria.uuid);
  }, [selectGenre]);

  const prefetchGenreOverview = usePrefetchGenreOverview<O>(scope, getBackendBaseUrl, criteriaOverviewSchema);
  const hoverPrefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hoverPrefetchTimerRef.current) clearTimeout(hoverPrefetchTimerRef.current);
    },
    [],
  );
  // Prefetch only after the pointer rests briefly, so sweeping across rows doesn't fire a request per row.
  const onNodeHover = useCallback(
    (node: { id: string }) => {
      if (hoverPrefetchTimerRef.current) clearTimeout(hoverPrefetchTimerRef.current);
      const genreUuid = genrePlaylistByNodeId.get(node.id)?.criteria?.uuid;
      if (!genreUuid) return;
      hoverPrefetchTimerRef.current = setTimeout(() => {
        void prefetchGenreOverview(genreUuid);
      }, HOVER_PREFETCH_DELAY_MS);
    },
    [genrePlaylistByNodeId, prefetchGenreOverview],
  );

  const canShowPopCore = useMemo(
    () =>
      hasMainstreamPopRoot(
        genrePlaylists.map((genrePlaylist) => ({
          parentId: genrePlaylist.parent?.uuid ?? null,
          name: genrePlaylist.name,
        })),
      ),
    [genrePlaylists],
  );

  // Unaccepted roots (and their subtrees) stay hidden until an admin accepts them. The tree has no
  // place for criteria-less playlists (Genreless).
  const visibleGenrePlaylists = useMemo(() => {
    const unacceptedRootUuids = new Set(genrePlaylists.filter((gp) => gp.isUnacceptedRoot).map((gp) => gp.uuid));
    const accepted = genrePlaylists.filter((gp) => !gp.isUnacceptedRoot && !unacceptedRootUuids.has(gp.root.uuid));
    return accepted.filter((gp) => gp.criteria);
  }, [genrePlaylists]);

  return {
    isLoading,
    isError,
    refetch: () => void refetch(),
    isFetching,
    genrePlaylists,
    focusUuids,
    genrePlaylistByNodeId,
    visibleGenrePlaylists,
    selectedGenreUuid,
    selectGenre,
    selectedNodeId,
    selectedGenrePlaylist,
    selectNode,
    selectGenrePlaylist,
    clearSelection,
    canShowPopCore,
    allowWheelRotation,
    toggleWheelRotation: () => setAllowWheelRotation((prev) => !prev),
    onNodeHover,
  };
}
