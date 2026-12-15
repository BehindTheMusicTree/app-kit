import { expect, test, type Page } from "@playwright/test";
import {
  CriteriaOverviewSchema,
  ReferenceGenreDetailedSchema,
} from "@behindthemusictree/app-kit/genre-tree";

const genre = { uuid: "00000000-0000-4000-8000-000000000001", name: "Jazz", tmtId: null };
const counts = { genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { all: 1 } };
const tree = {
  revision: "00000000-0000-4000-8000-000000000003",
  nodes: [{
    uuid: genre.uuid, name: genre.name, treeName: "global", displayParentId: null, rootId: genre.uuid,
    scene: null, isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0,
  }],
  edges: [],
};
const groupedCounts = { results: [{ genreId: genre.uuid, catalogueCount: 1, playableCount: 1 }] };
const detail = {
  ...genre, wikidataId: null, isOverview: false, summary: "Jazz summary.", parent: null, root: { ...genre, wikidataId: null },
  children: [], ascendants: [], ancestorEdges: [], catalogue: counts, criteriaPlaylist: { uuid: "00000000-0000-4000-8000-000000000002", name: "Jazz", ...counts }, essentialSongs: [], side: null,
  tracksCount: 1, createdOn: "2026-01-01T00:00:00Z", updatedOn: null,
};
ReferenceGenreDetailedSchema.parse(detail);
const overview = {
  ...genre, summary: "Jazz summary.", description: null, summarySourceUrl: null,
  side: null, essentialSongs: [],
};
CriteriaOverviewSchema.parse(overview);

async function openJazz(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  const unexpectedRequests: string[] = [];
  await page.route("**/api/grow-prototype-proxy/**", async (route) => {
    const path = new URL(route.request().url()).pathname
      .replace("/api/grow-prototype-proxy", "").replace(/\/$/, "");
    const responses: Record<string, unknown> = {
      "/genres/tree": tree,
      "/genres/selection-counts/grouped": groupedCounts,
      [`/genres/${genre.uuid}`]: detail,
      [`/genres/${genre.uuid}/overview`]: overview,
      [`/genres/${genre.uuid}/history`]: [],
      "/playback/context": { country: "FR" },
      "/library/songs": {
        overallTotal: 0, next: null, previous: null, results: [],
        page: 1, pageSize: 20, totalPages: 0,
      },
    };
    if (path === "/genres/selection-counts") {
      const genreId = new URL(route.request().url()).searchParams.get("genre");
      await route.fulfill({ json: { genreId, catalogueCount: 1, playableCount: 1 } });
      return;
    }
    if (!(path in responses)) {
      unexpectedRequests.push(path);
      await route.abort();
      return;
    }
    await route.fulfill({ json: responses[path] });
  });
  await page.goto(`/?genre=${genre.uuid}`);
  return unexpectedRequests;
}

for (const width of [390, 639, 640, 767]) {
  test(`search and account keep the sheet handle clickable at ${width}px`, async ({ page }) => {
    const unexpectedRequests = await openJazz(page, width);
    const search = page.getByRole("combobox");
    const account = page.getByRole("button", { name: "Account", exact: true });
    const handle = page.getByRole("button", { name: "Resize panel", exact: true });
    // Below md the name moves to the panel header, so the search stays empty and the header offers Close.
    await expect(page.getByRole("heading", { name: "Jazz", exact: true })).toBeVisible();
    await expect(search).toBeVisible();
    await expect(search).toHaveValue("");
    await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
    await expect(account).toBeVisible();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "true");
    // Trial clicks run browser hit testing without changing the expanded sheet.
    await search.click({ trial: true });
    await account.click({ trial: true });
    await handle.click();
    await expect(handle).toHaveAttribute("aria-expanded", "false");
    await account.click();
    await expect(page.getByText("Demo account", { exact: true })).toBeVisible();
    expect(unexpectedRequests).toEqual([]);
  });
}

test("the selected genre's name stays in the search field from md up", async ({ page }) => {
  const unexpectedRequests = await openJazz(page, 768);
  await expect(page.getByRole("combobox")).toHaveValue("Jazz");
  await expect(page.getByRole("button", { name: "Close panel", exact: true })).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});
