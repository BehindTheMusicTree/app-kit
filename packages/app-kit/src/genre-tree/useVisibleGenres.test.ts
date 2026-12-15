import { expect, it } from "vitest";
import { getArtistGenreFocus } from "./useVisibleGenres";

it("retains every ancestor of an artist's genres across multiple parents", () => {
  expect(getArtistGenreFocus([
    { genreId: "child", catalogueCount: 1, playableCount: 0 },
    { genreId: "other", catalogueCount: 0, playableCount: 0 },
    { genreId: null, catalogueCount: 1, playableCount: 1 },
  ], [
    { parentId: "primary", childId: "child" },
    { parentId: "secondary", childId: "child" },
    { parentId: "root", childId: "primary" },
    { parentId: "root", childId: "secondary" },
  ])).toEqual(new Set(["child", "primary", "secondary", "root"]));
});
