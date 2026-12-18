# app-kit

Two lockstep-versioned packages for BehindTheMusicTree React apps, consumed by
`grow-the-music-tree-frontend`:

- [`@behindthemusictree/app-kit`](packages/app-kit) — headless: transport, auth, popup state,
  player, and genre-tree data and state hooks. No styling.
- [`@behindthemusictree/app-kit-ui`](packages/app-kit-ui) — the styled BTMT components built on
  the hooks above, themed through CSS variables. See its README for the theme tokens.

Use app-kit alone to build a different design; add app-kit-ui for the BTMT one.

## Maintenance

Development moved to Grow. The source now lives in
[`grow-the-music-tree-frontend`](https://github.com/BehindTheMusicTree/grow-the-music-tree-frontend)
under `packages/app-kit` and `packages/app-kit-ui`, where Grow builds it from its workspace.
Open issues and pull requests there, not here.

Publishing to npm from this repository is legacy: the published versions (latest `48.4.2`)
stay available, and no new version is planned from here.

## app-kit

Published to npm, with a subpath per module (also re-exported from the root):

```tsx
import { useFetchWrapper } from "@behindthemusictree/app-kit/transport";
import { SessionProvider, useAuthCallback } from "@behindthemusictree/app-kit/auth";
import { PopupProvider, usePopup } from "@behindthemusictree/app-kit/popup";
import { PlayerProvider, type PlayerTrack } from "@behindthemusictree/app-kit/player";
import { useGenreTreeViewState, useGenreSearch } from "@behindthemusictree/app-kit/genre-tree";
```

- `transport` — fetch wrapper, query client, app-error types, subdomain base-URL builder
- `auth` — session context, code-exchange core, logout, `useAuthCallback`
- `popup` — popup context and state, `useConnectivityErrorPopup`, `useTrackUpload`
- `player` — generic `PlayerTrack`-based playback context (consumer supplies `loadTrack`)
- `genre-tree` — reference-scoped genre schemas, data hooks (`GenreScope`), track-list
  providers, and the `useGenreTreeViewState` / `useGenreSearch` hooks

Pieces are decoupled from any single app: `PlayerProvider` takes an injected `loadTrack`,
`useAuthCallback` takes injected pathnames and handlers, and track lists take an optional
`renderArtistLink`.

## grow-api schemas

`reference` reads (genres, genre playlists and tree, artists, songs, searches, region lexicon, song
history) are parsed with the Zod roots generated in `@behindthemusictree/grow-api`, a peer
dependency (`>=0.1.0-next.41 <0.2.0`). app-kit only adds what the generated roots cannot express:
count invariants, http(s)-only links and images, and re-parsing into the branded shapes shared with
the `me` scope. Reference schema tests parse fixtures from `src/genre-tree/__fixtures__/grow/`.

Consumers must upgrade the `grow-api` peer and use a compatible Grow backend before adopting
this version of app-kit. Reference genre lists, search results, details, detail roots and genre
playlist criteria require `tmtId` (nullable). Details and their parent and child entries require
`isOverview`. Reference details also require `ancestorEdges`: an empty array identifies a root.

## Genre selection

`useVisibleGenres` combines `genres/tree/` with grouped catalogue and playable counts.
For an artist, wait for `focusUuids` before rendering the filtered tree: `undefined` means
no focus is available yet, while an empty set means no matching genres. The reference tree needs
no session. `useGenreSelectionCounts`
loads counts for a single selection without a playlist ID.

Selection reads (tree, counts, grouped counts) sit under `["referenceGenres"]`. After an external curation edit, invalidating that public prefix refreshes them; no separate selection key needs invalidating.

## Genre music summaries

Reference genre detail and tree hooks require separate catalogue and playlist counts:
`genreOnlyTracksCount` and `genreAndSubgenresTracksCount`. Global genres expose inclusive
`global`, `regional`, and `all` counts; regional genres expose `all`. Inclusive counts already
contain the genre itself, and `all` is a deduplicated union. Personal playlists retain their
existing count contract.

`GenreMusicSelection` selects `genreOnly` or `genreAndSubgenres` with a subgenre scope. Use
`genreMusicCount` for the corresponding count and `genreMusicQueryParams` for API parameters.
Reference playback defaults to global subgenres for global genres and all subgenres for
regional genres. Genre playback goes through `playNewTrackListFromGenreSelection(selection, "reference", { label,
ordering?, startSongUuid? })`. Its list and queue read the same `library/songs/selection/` endpoint:
the catalogue without a filter, only playable songs with `playable=true`. Counts come from
`genres/selection-counts/`. A selection filtered by artist carries `artistUuid`. The detail panel's play counts
come from `useGenrePlayCounts`: one read per coverage the catalogue counts need (`genreOnly` is still read for the Genre button, which the panel omits for overviews), taking its `playableCount`, and `null` until all of them load (never a zero stand-in). Country availability can further restrict
the playback queue without changing global counts.

## Development

```bash
pnpm install
pnpm dev     # builds the package in watch mode + runs apps/playground
```

`apps/playground` is a small Vite app for exercising exported components against the staging
backend; it is not published. Its Playwright suite intercepts API and image requests with local
fixtures and runs at desktop and mobile widths. See [verification commands](CONTRIBUTING.md#5-verifying).

## Branching

Branch from `main` and open PRs against `main`. Squash merges use the PR title.

## Release

Release Please uses conventional PR titles to update both package versions in a single
release PR. After it merges, CI tags the version and publishes both packages to npm
through Trusted Publishing. See [CONTRIBUTING.md](CONTRIBUTING.md#8-releasing-for-maintainers).

## Genre identity and selection

`GenreTreeView` and `useGenreTreeViewState` accept `selectedGenreUuid` and
`onSelectedGenreUuidChange`. `selectedGenreUuid` is a raw `string | null`, so a URL
value can be passed as is: one that names no genre shows "Genre not found" in the
panel. `onSelectedGenreUuidChange` reports branded `GenreUuid` values. Renderer node IDs and playlist UUIDs remain internal
visualization/playback identities; they are never selection aliases.

A selected genre loads its own detail endpoint even when it has no node or
playlist. Family and ancestor navigation reports genre UUIDs. In the reference detail panel,
Ancestors renders the direct `ancestorEdges` as a graph, with one node per genre UUID and the
selected genre at the bottom. The personal panel retains its ancestry list. Genre share targets
use `{ kind: "genre", genreUuid, name, scope }` (plus optional artist context).
Hosts should write `?genre=<genre UUID>` consistently across views and handle old
playlist links as unavailable entities, without reinterpreting them.

Hosts injecting `SearchGroups` receive `onSelectGenre(uuid)` to open remote results
in the current view. A geographic region is optional context, independent of the
selected genre. Selection actions should reopen collapsed panels even when the
UUID is unchanged.
