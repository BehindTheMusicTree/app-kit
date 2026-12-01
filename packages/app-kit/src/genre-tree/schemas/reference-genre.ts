import { z } from "zod";
import { zV1GenresRetrieveResponse } from "@behindthemusictree/grow-api";
import { CriteriaDetailedSchema } from "./criteria/detailed";
import { CriteriaPlaylistSimpleSchema } from "./criteria-playlist/simple";
import { GenreCatalogueCountsSchema, GenreCountsSchema, GenrePlaylistSummarySchema } from "./genre-music";

interface GenreCountsShape {
  genreOnlyTracksCount: number;
  genreAndSubgenresTracksCount: Record<string, number>;
}

/** The count invariants the generated schemas cannot express: inclusive counts include the genre itself and the global/regional selections. */
function checkGenreCounts(counts: GenreCountsShape, path: (string | number)[], ctx: z.RefinementCtx) {
  const inclusive = counts.genreAndSubgenresTracksCount;
  const issue = (message: string) => ctx.addIssue({ code: "custom", path: [...path, "genreAndSubgenresTracksCount"], message });
  if (!Object.values(inclusive).every((count) => count >= counts.genreOnlyTracksCount)) {
    issue("Every inclusive count must include the genre itself");
  }
  if ("global" in inclusive && !(inclusive.all >= inclusive.global && inclusive.all >= (inclusive.regional ?? 0))) {
    issue("The combined count must include both scoped selections");
  }
}

export const ReferenceGenreDetailedSchema = zV1GenresRetrieveResponse.superRefine((genre, ctx) => {
  checkGenreCounts(genre.catalogue, ["catalogue"], ctx);
  checkGenreCounts(genre.criteriaPlaylist, ["criteriaPlaylist"], ctx);
});

export const ReferenceGenrePlaylistSchema = CriteriaPlaylistSimpleSchema.extend({
  ...GenreCountsSchema.shape,
  catalogue: GenreCatalogueCountsSchema,
}).superRefine((playlist, ctx) => {
  const counts = GenreCatalogueCountsSchema.safeParse(playlist);
  if (!counts.success) for (const issue of counts.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
});

export type ReferenceGenreDetailed = z.output<typeof ReferenceGenreDetailedSchema>;
export type ReferenceGenrePlaylist = z.infer<typeof ReferenceGenrePlaylistSchema>;
