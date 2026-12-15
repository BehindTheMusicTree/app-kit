import type { GenreUuid } from "../../schemas/ids";
import type { GenreSearchParams } from "../../schemas/reference";
import type { GenreScope } from "../../lib/reference-scope";
import type { GenreSelection } from "../../lib/genre-selection";

export const genreQueryKeys = {
  me: {
    all: ["genres"] as const,
    list: (page: number) => ["genres", "list", page] as const,
    detail: (id: GenreUuid) => ["genres", "detail", id] as const,
    byWikidataId: (qid: string) => ["genres", "byWikidataId", qid] as const,
    overview: (id: GenreUuid) => ["genres", "overview", id] as const,
  },
  reference: {
    all: ["referenceGenres"] as const,
    list: (page: number) => ["referenceGenres", "list", page] as const,
    detail: (id: GenreUuid) => ["referenceGenres", "detail", id] as const,
    byWikidataId: (qid: string) => ["referenceGenres", "byWikidataId", qid] as const,
    overview: (id: GenreUuid) => ["referenceGenres", "overview", id] as const,
  },
};

export const genreSearchQueryKeys = {
  search: (params: GenreSearchParams) => ["genreSearch", params] as const,
  regionLexicon: () => ["regionGenreLexicon"] as const,
};

export const genreSelectionQueryKeys = {
  all: ["genreSelection"] as const,
  scope: (scope: GenreScope) => ["genreSelection", scope] as const,
  tree: (scope: GenreScope, baseUrl: string) => ["genreSelection", scope, baseUrl, "tree"] as const,
  counts: (scope: GenreScope, baseUrl: string, selection: GenreSelection | null) =>
    ["genreSelection", scope, baseUrl, "counts", selection] as const,
  groupedCounts: (scope: GenreScope, baseUrl: string, artistUuid: string | null) =>
    ["genreSelection", scope, baseUrl, "groupedCounts", artistUuid] as const,
};

export const genreUpdateMutationKey = ["genres", "update"] as const;
