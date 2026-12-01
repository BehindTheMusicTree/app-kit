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
import { ReferenceGenreDetailedSchema, ReferenceGenrePlaylistSchema } from "./reference-genre";
import { ReferenceSongSchema } from "./reference-song";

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
