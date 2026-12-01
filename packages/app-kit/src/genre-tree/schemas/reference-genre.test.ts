import { describe, expect, it } from "vitest";
import { ReferenceGenreDetailedSchema, ReferenceGenrePlaylistSchema } from "./reference-genre";
import { ArtistGenreCountSchema } from "./artist-genre-count";
import { CriteriaPlaylistMinimumSchema } from "./criteria-playlist/minimum";

const identity = { uuid: "ec29efb8-3fc6-4e3b-9f24-98e9974d7979", name: "Jazz" };
const counts = { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 139, regional: 2, all: 140 } };
const wikidataIdentity = { ...identity, wikidataId: "Q8341" };
const criteria = {
  ...wikidataIdentity, parent: identity, createdOn: "2026-01-01T00:00:00Z", side: "core",
  primaryParents: [], secondaryParents: [],
};
const playlist = {
  ...identity, ...counts, catalogue: counts, criteria, parent: identity, root: identity,
  tracksCount: 139, songsCount: 139, createdOn: "2026-01-01T00:00:00Z", updatedOn: null, isUnacceptedRoot: false, isUmbrella: false, scene: null,
};
const detail = {
  ...wikidataIdentity, catalogue: counts, criteriaPlaylist: { ...identity, ...counts },
  parent: null, root: wikidataIdentity, children: [], ascendants: [], side: "left",
  essentialSongs: [], tracksCount: 0, createdOn: "2026-01-01T00:00:00Z", updatedOn: null,
};

describe("reference genre contracts", () => {
  it("preserves distinct catalogue and playlist summaries on tree and detail responses", () => {
    expect(ReferenceGenreDetailedSchema.parse(detail).criteriaPlaylist).toMatchObject(counts);
    expect(ReferenceGenrePlaylistSchema.parse([playlist])[0]).toMatchObject({ ...counts, catalogue: counts });
  });

  it("accepts detail without a criteria playlist", () => {
    expect(ReferenceGenreDetailedSchema.parse({ ...detail, criteriaPlaylist: null }).criteriaPlaylist).toBeNull();
  });

  it("rejects inconsistent catalogue and playlist counts", () => {
    const inclusive = (global: number, all: number) => ({ genreOnlyTracksCount: 5, genreAndSubgenresTracksCount: { global, regional: 5, all } });
    const parse = (override: object) => ReferenceGenreDetailedSchema.safeParse({ ...detail, ...override }).success;
    expect(parse({ catalogue: inclusive(10, 10) })).toBe(true);
    expect(parse({ catalogue: inclusive(4, 10) })).toBe(false);
    expect(parse({ catalogue: inclusive(10, 8) })).toBe(false);
    expect(parse({ criteriaPlaylist: { ...identity, ...inclusive(4, 10) } })).toBe(false);
  });

  it("rejects tree rows whose combined count excludes a scoped selection", () => {
    const bad = { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 10, regional: 2, all: 5 } };
    expect(ReferenceGenrePlaylistSchema.safeParse([{ ...playlist, ...bad }]).success).toBe(false);
    expect(ReferenceGenrePlaylistSchema.safeParse([{ ...playlist, catalogue: bad }]).success).toBe(false);
  });

  it("requires both populations on music summaries while keeping identities minimal", () => {
    expect(CriteriaPlaylistMinimumSchema.parse(identity)).toEqual(identity);
    expect(ReferenceGenreDetailedSchema.safeParse({ ...detail, catalogue: undefined }).success).toBe(false);
    expect(ReferenceGenreDetailedSchema.safeParse({ ...detail, criteriaPlaylist: identity }).success).toBe(false);
    expect(ReferenceGenrePlaylistSchema.safeParse([{ ...playlist, genreOnlyTracksCount: undefined }]).success).toBe(false);
    expect(ReferenceGenrePlaylistSchema.safeParse([{ ...playlist, catalogue: undefined }]).success).toBe(false);
  });

  it("rejects an artist playlist selection smaller than its direct population", () => {
    const row = { genrePlaylist: identity.uuid, ...counts, catalogue: counts, tracksCount: 139, songsCount: 140 };
    expect(ArtistGenreCountSchema.safeParse(row).success).toBe(true);
    expect(ArtistGenreCountSchema.safeParse({ ...row, genreOnlyTracksCount: 3 }).success).toBe(false);
  });
});
