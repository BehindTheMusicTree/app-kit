import { z } from "zod";
import {
  zV1GenresCreateBody,
  zV1GenresCreateResponse,
  zV1GenresListResponse,
  zV1GenresOverviewRetrieveResponse,
  zV1GenresUpdateBody,
  zV1GenresUpdateResponse,
} from "@behindthemusictree/grow-api";
import { ReferenceGenreDetailedSchema, type ReferenceGenreDetailed } from "./schemas/reference-genre";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { useSession } from "../auth/SessionContext";
import { useInvalidateAllGenrePlaylistQueries } from "./useGenrePlaylist";
import { parseWithLog } from "../transport/lib/parse-with-log";
import { PaginatedResponseSchema } from "../transport/lib/paginated-response";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { useValidatedMutation } from "../transport/lib/use-validated-mutation";
import { Scope } from "../transport/lib/scope";
import { resourceRetry, toResourceResult, type ResourceResult } from "../transport/lib/resource-result";
import { CriteriaDetailedSchema, CriteriaDetailed } from "./schemas/criteria/detailed";
import { CriteriaOverviewSchema, CriteriaOverview } from "./schemas/criteria/overview";
import { CriteriaMinimumSchema } from "./schemas/criteria/minimum";
import { CriteriaSimpleSchema } from "./schemas/criteria/simple";
import { CriteriaCreationSchema } from "./schemas/criteria/creation";
import { CriteriaUpdateSchema } from "./schemas/criteria/update";
import { GenreUuidSchema, toGenreUuid, type GenreUuid } from "./schemas/ids";
import { genreEndpoints, genreQueryKeys, genreUpdateMutationKey } from "./api/genres";

/** The reference scope parses with the generated root, `me` with the local schema. */
function schemaForScope<R, M>(scope: Scope, reference: z.ZodType<R, unknown>, me: z.ZodType<M, unknown>): z.ZodType<R | M, unknown> {
  return scope === "reference" ? reference : me;
}

export function useListGenres(
  page = 1,
  pageSize: number | string = 50,
  scope: Scope,
  getBackendBaseUrl: () => string,
) {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const { session, sessionRestored } = useSession();
  const endpoint = scope === "reference" ? genreEndpoints.reference.list() : genreEndpoints.me.list();

  return useQueryWithParse({
    queryKey: scope === "reference" ? genreQueryKeys.reference.list(page) : genreQueryKeys.me.list(page),
    queryFn: () => fetch(endpoint, true, scope === "me", {}, { page, pageSize }),
    schema: schemaForScope(scope, zV1GenresListResponse, PaginatedResponseSchema(CriteriaSimpleSchema)),
    context: "useListGenres",
    enabled: scope === "reference" || (sessionRestored && !!session?.accessToken),
  });
}

export function useFetchGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useCallback(
    async (id: GenreUuid): Promise<GenreDetail> => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.detail(id) : genreEndpoints.me.detail(id);
      const response = await fetch(endpoint, true, scope === "me");
      return parseWithLog(schemaForScope(scope, ReferenceGenreDetailedSchema, CriteriaDetailedSchema), response, "useFetchGenre");
    },
    [fetch, scope],
  );
}

/** The `me` genre detail, or the reference one as the API serves it. */
export type GenreDetail = CriteriaDetailed | ReferenceGenreDetailed;

export type UseGenreResult<D extends GenreDetail = GenreDetail> =
  | Exclude<ResourceResult<D>, { status: "success" }>
  | { status: "success"; genre: D };

/** `id` may be a raw URL value: a malformed uuid is not found without a request. */
export function useFetchGenreDetail<D extends GenreDetail = GenreDetail>(
  id: string | null,
  scope: Scope,
  getBackendBaseUrl: () => string,
  // The default only applies when D is left at its GenreDetail default.
  schema: z.ZodType<D, unknown> = schemaForScope(scope, ReferenceGenreDetailedSchema, CriteriaDetailedSchema) as unknown as z.ZodType<D, unknown>,
): UseGenreResult<D> {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const queryKeys = scope === "reference" ? genreQueryKeys.reference : genreQueryKeys.me;
  const endpoints = scope === "reference" ? genreEndpoints.reference : genreEndpoints.me;

  const validUuid = toGenreUuid(id);
  // Disabled queries never run queryFn, so the empty placeholder is only a stable cache key.
  const genreUuid = validUuid ?? ("" as GenreUuid);
  const { data, error, isPending } = useQueryWithParse({
    queryKey: scope === "reference" ? [...queryKeys.detail(genreUuid), getBackendBaseUrl(), "genreMusicV1"] : queryKeys.detail(genreUuid),
    queryFn: () => fetch(endpoints.detail(genreUuid), true, scope === "me"),
    schema,
    context: "useFetchGenreDetail",
    enabled: validUuid !== null,
    retry: resourceRetry,
  });

  const result = toResourceResult({ id, isValidId: validUuid !== null, data, error, isPending });
  return result.status === "success" ? { status: "success", genre: result.data } : result;
}

/** The genre carrying a Wikidata item id: `undefined` while loading or disabled, `null` when the API has none. */
export function useGenreByWikidataId(qid: string | null, scope: Scope, getBackendBaseUrl: () => string) {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const queryKeys = scope === "reference" ? genreQueryKeys.reference : genreQueryKeys.me;
  const endpoints = scope === "reference" ? genreEndpoints.reference : genreEndpoints.me;
  const { data, ...rest } = useQueryWithParse({
    queryKey: queryKeys.byWikidataId(qid ?? ""),
    queryFn: () => fetch(endpoints.list(), true, scope === "me", {}, { wikidataId: qid ?? "", pageSize: 1 }),
    schema: schemaForScope(scope, zV1GenresListResponse, PaginatedResponseSchema(CriteriaMinimumSchema)),
    context: "useGenreByWikidataId",
    enabled: qid !== null,
  });
  return { ...rest, data: data === undefined ? undefined : (data.results[0] ?? null) };
}

/** The `me` genre overview, or the reference one as the API serves it. */
export type GenreOverview = CriteriaOverview | z.output<typeof zV1GenresOverviewRetrieveResponse>;

const defaultOverviewSchema = (scope: Scope) => schemaForScope(scope, zV1GenresOverviewRetrieveResponse, CriteriaOverviewSchema);

const GENRE_OVERVIEW_STALE_TIME_MS = 60_000;

function useGenreOverviewQueryOptions<O extends GenreOverview>(
  scope: Scope,
  getBackendBaseUrl: () => string,
  schema: z.ZodType<O, unknown>,
) {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useCallback(
    (id: GenreUuid) => {
      const queryKeys = scope === "reference" ? genreQueryKeys.reference : genreQueryKeys.me;
      const endpoints = scope === "reference" ? genreEndpoints.reference : genreEndpoints.me;
      return {
        queryKey: queryKeys.overview(id),
        queryFn: async () =>
          parseWithLog(schema, await fetch(endpoints.overview(id), true, scope === "me"), "useFetchGenreOverview"),
        staleTime: GENRE_OVERVIEW_STALE_TIME_MS,
        retry: resourceRetry,
      };
    },
    [fetch, scope, schema],
  );
}

export function useFetchGenreOverview<O extends GenreOverview = GenreOverview>(
  id: GenreUuid | null,
  scope: Scope,
  getBackendBaseUrl: () => string,
  // The default only applies when O is left at its GenreOverview default.
  schema: z.ZodType<O, unknown> = defaultOverviewSchema(scope) as unknown as z.ZodType<O, unknown>,
) {
  const queryOptions = useGenreOverviewQueryOptions(scope, getBackendBaseUrl, schema);
  // Disabled queries never run queryFn, so the empty placeholder is only a stable cache key.
  return useQuery({ ...queryOptions(id ?? ("" as GenreUuid)), enabled: id !== null });
}

export function usePrefetchGenreOverview<O extends GenreOverview = GenreOverview>(
  scope: Scope,
  getBackendBaseUrl: () => string,
  schema: z.ZodType<O, unknown> = defaultOverviewSchema(scope) as unknown as z.ZodType<O, unknown>,
) {
  const queryClient = useQueryClient();
  const queryOptions = useGenreOverviewQueryOptions(scope, getBackendBaseUrl, schema);
  return useCallback((id: GenreUuid) => queryClient.prefetchQuery(queryOptions(id)), [queryClient, queryOptions]);
}

function useRefreshGenreTree(scope: Scope) {
  const queryClient = useQueryClient();
  const invalidateAllGenrePlaylistQueries = useInvalidateAllGenrePlaylistQueries();

  // Returned so the mutation stays pending until the tree has refetched.
  return ({ changedUuid, deletedUuid }: { changedUuid?: GenreUuid; deletedUuid?: GenreUuid } = {}) => {
    const queryKeys = scope === "reference" ? genreQueryKeys.reference : genreQueryKeys.me;
    if (deletedUuid) {
      // Evicted rather than invalidated: refetching a deleted genre 404s and would hold the delete pending.
      queryClient.removeQueries({ queryKey: queryKeys.detail(deletedUuid) });
      queryClient.removeQueries({ queryKey: queryKeys.overview(deletedUuid) });
    }
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.all }),
      ...(changedUuid ? [queryClient.invalidateQueries({ queryKey: queryKeys.detail(changedUuid) })] : []),
      invalidateAllGenrePlaylistQueries(),
    ]);
  };
}

export function useCreateGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: schemaForScope(scope, zV1GenresCreateBody, CriteriaCreationSchema),
    outputSchema: schemaForScope(scope, zV1GenresCreateResponse, CriteriaDetailedSchema),
    mutationFn: async (data) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.create() : genreEndpoints.me.create();
      const response = await fetch(endpoint, true, scope === "me", {
        method: "POST",
        body: JSON.stringify(data),
      });
      return response;
    },
    onSuccess: () => refreshGenreTree(),
  });
}

export function useUpdateGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  const { mutate, mutateAsync, isPending, formErrors } = useValidatedMutation({
    inputSchema: z.object({
      uuid: GenreUuidSchema,
      data: schemaForScope(scope, zV1GenresUpdateBody, CriteriaUpdateSchema),
    }),
    outputSchema: schemaForScope(scope, zV1GenresUpdateResponse, CriteriaDetailedSchema),
    mutationFn: async ({ uuid, data }) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.update(uuid) : genreEndpoints.me.update(uuid);
      const response = await fetch(endpoint, true, scope === "me", {
        method: "PUT",
        body: JSON.stringify(data),
      });
      return response;
    },
    mutationKey: genreUpdateMutationKey,
    onSuccess: (_, { uuid }) => {
      void refreshGenreTree({ changedUuid: uuid });
    },
  });

  const renameGenre = (uuid: GenreUuid, name: string) => {
    mutate({ uuid, data: { name } });
  };

  const updateGenreParent = async (uuid: GenreUuid, parentUuid: GenreUuid | null) => {
    await mutateAsync({ uuid, data: { parent: parentUuid } });
  };

  return { mutate, renameGenre, updateGenreParent, isPending, formErrors };
}

export function useDeleteGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: z.object({ uuid: GenreUuidSchema }),
    outputSchema: z.null(),
    mutationFn: async ({ uuid }) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.delete(uuid) : genreEndpoints.me.delete(uuid);
      // Global error handling makes the wrapper return null too, indistinguishable from a 204.
      return fetch(endpoint, true, scope === "me", { method: "DELETE" }, undefined, false, true);
    },
    onSuccess: (_, { uuid }) => refreshGenreTree({ deletedUuid: uuid }),
  });
}
