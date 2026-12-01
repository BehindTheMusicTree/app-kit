import { z } from "zod";
import { zV1LibrarySongsRetrieveResponse } from "@behindthemusictree/grow-api";
import { SongDetailedSchema } from "./song/detailed";

// Shared song consumers take the branded `me` shape: re-parse into it once the generated contract holds.
export const ReferenceSongSchema = zV1LibrarySongsRetrieveResponse.transform((song, ctx) => {
  const branded = SongDetailedSchema.safeParse(song);
  if (branded.success) return branded.data;
  for (const issue of branded.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  return z.NEVER;
});
