import { z } from "zod";
import { zV1GenresRetrieveResponse, zV1GenrePlaylistsTreeListResponse } from "@behindthemusictree/grow-api";
import { CriteriaDetailedSchema } from "./criteria/detailed";
import { CriteriaPlaylistSimpleSchema } from "./criteria-playlist/simple";
import { GenreCountsSchema, GenrePlaylistSummarySchema } from "./genre-music";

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

// The previous local schema accepted a null `criteriaPlaylist` (a genre without a playlist); the generated root
// declares it non-null. Keep it nullable here until grow-api#672 settles the contract.
export const ReferenceGenreDetailedSchema = zV1GenresRetrieveResponse
  .extend({ criteriaPlaylist: zV1GenresRetrieveResponse.shape.criteriaPlaylist.nullable() })
  .superRefine((genre, ctx) => {
    checkGenreCounts(genre.catalogue, ["catalogue"], ctx);
    if (genre.criteriaPlaylist) checkGenreCounts(genre.criteriaPlaylist, ["criteriaPlaylist"], ctx);
  });


// grow-api@0.1.0-next.8 omits the playlist-level genre counts that the backend sends (grow-api#672 declares them);
// they are read here so the invariants hold, and the extension is redundant once next.9 is the floor.
const generatedTreeRow = zV1GenrePlaylistsTreeListResponse.element;

// The backend sends null for a root playlist's `parent` and `criteria` (and a root criteria's `parent`); the generated
// roots declare them non-null. Relax them here until grow-api declares the nullability.
const ReferenceGenrePlaylistRowSchema = generatedTreeRow.extend({
  ...GenreCountsSchema.shape,
  criteria: generatedTreeRow.shape.criteria
    .extend({ parent: generatedTreeRow.shape.criteria.shape.parent.nullable() })
    .nullable(),
  parent: generatedTreeRow.shape.parent.nullable(),
});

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
