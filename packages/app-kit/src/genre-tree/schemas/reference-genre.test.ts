import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  zRegionMapGenresResponse,
  zV1ArtistsGenreCountsListResponse,
  zV1ArtistsSearchListResponse,
  zV1GenrePlaylistsRetrieveResponse,
  zV1GenrePlaylistsTracksListResponse,
  zV1GenresListResponse,
  zV1GenresOverviewRetrieveResponse,
  zV1GenresSearchListResponse,
} from "@behindthemusictree/grow-api";
import { ReferenceArtistGenreCountsSchema, ReferenceArtistSchema } from "./reference-artist";
import { ReferenceSongSchema } from "./reference-song";
import { isSongSearchResultPlayable, type SongSearchResult } from "./reference";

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

// Responses captured from grow-api staging, cut to a few items per list.
const fixture = (name: string): any =>
  JSON.parse(readFileSync(resolve(process.cwd(), `src/genre-tree/__fixtures__/grow/${name}.json`), "utf8"));

describe("grow-api generated roots accept the captured responses", () => {
  it.each([
    ["genresList", zV1GenresListResponse],
    ["byWikidata", zV1GenresListResponse],
    ["genreOverview", zV1GenresOverviewRetrieveResponse],
    ["playlistDetail", zV1GenrePlaylistsRetrieveResponse],
    ["regionGenres", zRegionMapGenresResponse],
    ["searchArtists", zV1ArtistsSearchListResponse],
    ["searchGenres", zV1GenresSearchListResponse],
    ["artistCounts", zV1ArtistsGenreCountsListResponse],
  ])("%s", (name, schema) => {
    const result = schema.safeParse(fixture(name));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  // grow-api#672: the backend sends `album: null` for tracks without album; the generated root requires an object.
  it("playlistTracks differ from the generated root only by nullable albums", () => {
    const page = fixture("playlistTracks");
    const issues = zV1GenrePlaylistsTracksListResponse.safeParse(page).error?.issues ?? [];
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.path.at(-1) === "album")).toBe(true);

    const withAlbum = structuredClone(page);
    for (const rel of withAlbum.results) rel.track.album ??= { uuid: "00000000-0000-4000-8000-000000000001", name: "Album", albumArtists: [] };
    expect(zV1GenrePlaylistsTracksListResponse.safeParse(withAlbum).error?.issues ?? []).toEqual([]);
  });
});

describe("refined reference schemas accept the captured responses", () => {
  it.each([
    ["genreDetail", ReferenceGenreDetailedSchema],
    ["tree", ReferenceGenrePlaylistSchema],
    ["artistDetail", ReferenceArtistSchema],
    ["artistCounts", ReferenceArtistGenreCountsSchema],
    ["songDetail", ReferenceSongSchema],
  ])("%s", (name, schema) => {
    const result = schema.safeParse(fixture(name));
    expect(result.error?.issues ?? []).toEqual([]);
  });
});

describe("refinements the generated roots cannot express", () => {
  it("rejects a combined count below a scoped one", () => {
    const genre = fixture("genreDetail");
    genre.catalogue.genreAndSubgenresTracksCount = { global: 5, regional: 1, all: 2 };
    expect(ReferenceGenreDetailedSchema.safeParse(genre).success).toBe(false);
  });

  it("rejects an inclusive count below the genre's own", () => {
    const genre = fixture("genreDetail");
    genre.catalogue.genreOnlyTracksCount = 9;
    genre.catalogue.genreAndSubgenresTracksCount = { global: 1, regional: 1, all: 1 };
    expect(ReferenceGenreDetailedSchema.safeParse(genre).success).toBe(false);
  });

  it("rejects an incoherent tree playlist", () => {
    const tree = fixture("tree");
    tree[0].catalogue.genreAndSubgenresTracksCount = { global: 5, regional: 0, all: 1 };
    expect(ReferenceGenrePlaylistSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects a non-http(s) artist link", () => {
    const artist = fixture("artistDetail");
    artist.links = [{ kind: "official", url: "javascript:alert(1)" }];
    expect(ReferenceArtistSchema.safeParse(artist).success).toBe(false);
  });

  it("rejects an artist image with a non-http(s) url", () => {
    const artist = fixture("artistDetail");
    artist.image = { ...(artist.image ?? {}), url: "data:text/html,x" };
    expect(ReferenceArtistSchema.safeParse(artist).success).toBe(false);
  });
});

describe("branded re-parse failures", () => {
  it("reports branded song issues with their path", () => {
    const detail = fixture("songDetail");
    const song = { ...detail, youtubeVideo: { ...detail.youtubeVideo, unplayableReason: "not-a-reason" } };
    const result = ReferenceSongSchema.safeParse(song);
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path.includes("unplayableReason"))).toBe(true);
  });

  it("reports branded tree issues with their path", () => {
    const tree = fixture("tree");
    tree[0].uuid = "not-a-uuid";
    const result = ReferenceGenrePlaylistSchema.safeParse(tree);
    expect(result.success).toBe(false);
  });
});

describe("isSongSearchResultPlayable", () => {
  it("is true only without an unplayable reason", () => {
    const result = (unplayableReason: string | null) => ({ youtubeVideo: { unplayableReason } }) as unknown as SongSearchResult;
    expect(isSongSearchResultPlayable(result(null))).toBe(true);
    expect(isSongSearchResultPlayable(result("blocked"))).toBe(false);
  });
});
