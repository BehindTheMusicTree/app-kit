import { genreMusicSelectionKey, type GenreMusicSelection } from "../../../lib/genre-music-selection";
import type { GenreUuid } from "../../../schemas/ids";
import type { GenreSelection, GenreSelectionMode, GenreSelectionOrdering } from "../../../lib/genre-selection";
import type { GenreScope } from "../../../lib/reference-scope";
import { genreSelectionQueryKeys } from "../../genres/queryKeys";

/** Isolates a track list by scope, backend, filters, mode and ordering; a tree refresh invalidates it with `genreSelectionQueryKeys.all`. */
export const genreSelectionTrackQueryKey = (
  scope: GenreScope, baseUrl: string, selection: GenreSelection, mode: GenreSelectionMode, ordering: GenreSelectionOrdering | undefined,
) => [...genreSelectionQueryKeys.scope(scope), baseUrl, "tracks", selection, mode, ordering ?? null] as const;

export const makeSongQueryKeys = (prefix: string) => ({
  all: [`${prefix}Songs`] as const,
  list: (page: number) => [`${prefix}Songs`, "list", page] as const,
  detail: (uuid: string | null) => [`${prefix}Songs`, "detail", uuid] as const,
  history: (uuid: string | null) => [`${prefix}Songs`, "history", uuid] as const,
  search: (params: { q: string; limit?: number; genre?: string; playable?: boolean }) =>
    [`${prefix}Songs`, "search", params] as const,
  // baseUrl keeps distinct backends sharing a scope (e.g. grow and its prototype proxy) apart.
  byGenre: (baseUrl: string, genreUuid: GenreUuid, selection?: GenreMusicSelection) => [`${prefix}Songs`, baseUrl, "genre", genreUuid, ...genreMusicSelectionKey(selection)] as const,
});
