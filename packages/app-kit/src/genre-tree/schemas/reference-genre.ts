import { z } from "zod";
import { zV1GenresRetrieveResponse, zV1GenrePlaylistsTreeListResponse } from "@behindthemusictree/grow-api";
import { CriteriaPlaylistSimpleSchema } from "./criteria-playlist/simple";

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
  if (genre.criteriaPlaylist) checkGenreCounts(genre.criteriaPlaylist, ["criteriaPlaylist"], ctx);
});

const ReferenceGenrePlaylistRowSchema = zV1GenrePlaylistsTreeListResponse.element;

export const ReferenceGenrePlaylistSchema = z.array(ReferenceGenrePlaylistRowSchema).superRefine((playlists, ctx) => {
  playlists.forEach((playlist, index) => {
    checkGenreCounts(playlist, [index], ctx);
    checkGenreCounts(playlist.catalogue, [index, "catalogue"], ctx);
  });
  // The tree feeds branded-id consumers shared with the me scope: re-parse into their shape once the generated contract holds.
}).transform((playlists, ctx) => {
  const branded = z.array(CriteriaPlaylistSimpleSchema).safeParse(playlists);
  if (branded.success) return branded.data;
  for (const issue of branded.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  return z.NEVER;
});

export type ReferenceGenreDetailed = z.output<typeof ReferenceGenreDetailedSchema>;
export type ReferenceGenrePlaylist = z.output<typeof ReferenceGenrePlaylistSchema>[number];
