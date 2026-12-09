"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { z } from "zod";
import { FaPlay, FaPause } from "react-icons/fa";
import { PanelSection, RingLoader, Skeleton } from "@behindthemusictree/ui";

import { useSession } from "@behindthemusictree/app-kit/auth";
import { usePlaybackContext, usePlaybackFetch } from "@behindthemusictree/app-kit/transport";
import { PaginatedResponseSchema } from "@behindthemusictree/app-kit/transport";
import { parseWithLog } from "@behindthemusictree/app-kit/transport";
import { usePlayer } from "@behindthemusictree/app-kit/player";
import { PlayStates } from "@behindthemusictree/app-kit/player";
import { usePopup } from "@behindthemusictree/app-kit/popup";
import InternalErrorPopup from "../popup/InternalErrorPopup";
import { AppError, ErrorCode } from "@behindthemusictree/app-kit/transport";
import { Scope } from "@behindthemusictree/app-kit/transport";
import { genreMusicQueryParams, type GenreMusicSelection } from "@behindthemusictree/app-kit/genre-tree";
import { genrePlaylistQueryKeys } from "@behindthemusictree/app-kit/genre-tree";
import { libraryEndpoints, libraryQueryKeys } from "@behindthemusictree/app-kit/genre-tree";
import { CriteriaPlaylistMinimum, type GenreUuid } from "@behindthemusictree/app-kit/genre-tree";
import { TrackBase } from "@behindthemusictree/app-kit/genre-tree";
import { isSong, songUnplayableReason, SongDetailedSchema } from "@behindthemusictree/app-kit/genre-tree";
import { GenrePlaylistTracksPage, TracksFailureAlreadyReportedError, useTrackList } from "@behindthemusictree/app-kit/genre-tree";
import { MusicBrainzRecordingLink } from "./MusicBrainzRecordingLink";
import { ArtistNames, RenderArtistLink, type RenderSongLink } from "@behindthemusictree/app-kit/genre-tree";
import { capitalize, useTrackNoun } from "@behindthemusictree/app-kit/track-noun";

const CATALOGUE_PAGE_SIZE = 100;
// withTotal=false: the backend skips COUNT(*) and pages by keyset cursor, so huge genre subtrees
// stay O(page) at any depth; page numbers and totals are then null.
const SongPageSchema = PaginatedResponseSchema(SongDetailedSchema).extend({
  overallTotal: z.number().nullable(),
  page: z.number().nullable(),
  totalPages: z.number().nullable(),
});

// Container query on the list (arbitrary variant: Tailwind 3 core has no `@container`): once the
// list is wide (expanded info panel), title, artist and album become columns instead of one line.
// Class names stay literal so Tailwind's scanner sees them.
const TEXT_CELL = "min-w-0 flex-1 truncate [@container(min-width:40rem)]:flex [@container(min-width:40rem)]:gap-2";
const TITLE_CELL = "[@container(min-width:40rem)]:flex-[2] [@container(min-width:40rem)]:truncate";
const COLUMN_CELL = "[@container(min-width:40rem)]:flex-1 [@container(min-width:40rem)]:truncate";
const ALBUM_CELL = `hidden [@container(min-width:40rem)]:block ${COLUMN_CELL}`;
const SEPARATOR = "[@container(min-width:40rem)]:hidden";

const nextCursor = (next: string): string => {
  const cursor = new URL(next).searchParams.get("cursor");
  if (!cursor) throw new Error(`Songs next link has no cursor: ${next}`);
  return cursor;
};

// Songs are not narrowed to SongDetailed here: "me" scope lists uploaded tracks too.
export type GenrePlaylistTracksSlots = {
  /** Rendered first in each row, e.g. a selection checkbox. `index` is the row's position in the loaded list. */
  renderSongLeading?: (song: TrackBase, index: number) => ReactNode;
  /** Rendered last in each row. The song's own genre is `song.genre`. */
  renderSongActions?: (song: TrackBase) => ReactNode;
  /** Rendered between the title and the list, e.g. a "+ Link" button or a selection bar. */
  renderTracksToolbar?: () => ReactNode;
};

export type GenrePlaylistTracksProps = GenrePlaylistTracksSlots & {
  genreUuid: GenreUuid;
  genrePlaylist: CriteriaPlaylistMinimum | null;
  genreName?: string;
  selection?: GenreMusicSelection;
  scope: Scope;
  getBackendBaseUrl: () => string;
  /** When set, artist names render through it (e.g. a router `Link`). */
  renderArtistLink?: RenderArtistLink;
  /** When set, song titles render through it (e.g. open the song panel) instead of linking to MusicBrainz. */
  renderSongLink?: RenderSongLink;
  /** When set, lists and plays only this artist's songs in the genre. */
  artist?: { uuid: string; name: string } | null;
};

/**
 * "reference" lists the genre's whole songs catalogue (genre subtree), playable songs first, then the unplayable ones (`playableFirst`), while
 * row playback uses the playable catalogue. The genre Play action uses playlist members. Other scopes have no catalogue endpoint; their
 * playlist is the catalogue (e.g. hear's uploaded tracks are always playable).
 */
export function GenrePlaylistTracks({
  genreUuid,
  genrePlaylist,
  genreName: selectedGenreName,
  selection,
  scope,
  getBackendBaseUrl,
  renderArtistLink,
  renderSongLink,
  renderSongLeading,
  renderSongActions,
  renderTracksToolbar,
  artist = null,
}: GenrePlaylistTracksProps) {
  const { fetchGenrePlaylistTracksPage, playNewTrackListFromGenrePlaylist, playNewTrackListFromArtist, playNewTrackListFromGenreCatalogue } = useTrackList();
  const { session, sessionRestored } = useSession();
  const { playerTrackObject, playState, handlePlayPauseAction } = usePlayer();
  const { showPopup } = usePopup();
  const trackNoun = useTrackNoun();
  const uuid = genrePlaylist?.uuid;
  const genreName = selectedGenreName ?? genrePlaylist?.name ?? "Genre";

  const { fetchBound } = usePlaybackFetch(getBackendBaseUrl);
  const playback = usePlaybackContext();

  const { data, isPending, isError, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: [...(
      scope === "me"
        ? (uuid ? genrePlaylistQueryKeys.me.tracks(uuid) : ["missing-personal-genre-playlist", genreUuid])
        : artist
          ? [...libraryQueryKeys.reference.songs.byGenre(getBackendBaseUrl(), genreUuid, selection), "artist", artist.uuid]
          : libraryQueryKeys.reference.songs.byGenre(getBackendBaseUrl(), genreUuid, selection)
    ), ...(playback.key ? [playback.key] : [])],
    queryFn: async ({ pageParam }): Promise<Omit<GenrePlaylistTracksPage<TrackBase>, "total" | "nextPage"> & { total: number | null; nextPage: number | string | null }> => {
      if (scope === "me") {
        if (!uuid) throw new Error("Personal genre has no playlist");
        return fetchGenrePlaylistTracksPage(uuid, scope, Number(pageParam));
      }
      const response = await fetchBound(
        libraryEndpoints.reference.songs.list(),
        true,
        false,
        {},
        { genre: genreUuid, ...genreMusicQueryParams(selection), ...(artist && { artist: artist.uuid }), pageSize: CATALOGUE_PAGE_SIZE, withTotal: false, playableFirst: true, ...(pageParam && { cursor: pageParam }) },
      );
      const parsed = parseWithLog(SongPageSchema, response, "GenrePlaylistTracks");
      return { tracks: parsed.results, total: parsed.overallTotal, nextPage: parsed.next ? nextCursor(parsed.next) : null };
    },
    initialPageParam: scope === "me" ? 1 : "",
    getNextPageParam: (lastPage) => lastPage.nextPage ?? undefined,
    enabled: playback.ready && (scope !== "me" || (uuid !== undefined && sessionRestored && !!session?.accessToken)),
    retry: (failureCount, error) => failureCount < 1 && error instanceof DOMException && error.name === "AbortError",
    retryDelay: 0,
  });

  // State, not a ref object: PanelSection unmounts its body when collapsed, so the observer must
  // re-attach when the sentinel remounts.
  const [sentinel, setSentinel] = useState<HTMLLIElement | null>(null);
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !sentinel) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void fetchNextPage();
      }
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, sentinel]);

  const pages = data?.pages ?? [];
  const tracks = pages.flatMap((page) => page.tracks);
  const total = pages[0]?.total ?? undefined;

  const play = (startSongUuid: string) => {
    const started = artist
      ? playNewTrackListFromArtist(artist, scope, {
        startSongUuid, ordering: "title", genreUuid, ...(selection && { selection }),
      })
      : scope === "reference"
        ? playNewTrackListFromGenreCatalogue({ uuid: genreUuid, name: genreName }, scope, { startSongUuid, ...(selection && { selection }) })
        : genrePlaylist ? playNewTrackListFromGenrePlaylist(genrePlaylist, scope, { startSongUuid }) : Promise.reject(new Error("Personal genre has no playlist"));
    started.catch((error) => {
      console.error("Failed to play genre playlist:", error);
      if (error instanceof TracksFailureAlreadyReportedError) return;
      showPopup(<InternalErrorPopup errorCode={error instanceof AppError ? error.code : ErrorCode.CLIENT_UNKNOWN} />);
    });
  };

  return (
    <PanelSection title={`${capitalize(trackNoun.plural)}${total !== undefined ? ` (${total})` : ""}`}>
      <div>
      {renderTracksToolbar?.()}
      {scope === "me" && !genrePlaylist ? (
        <p>—</p>
      ) : isPending ? (
        <Skeleton className="h-4 w-3/4" aria-busy="true" />
      ) : isError && tracks.length === 0 ? (
        <p role="alert">
          Couldn&apos;t load {trackNoun.plural}.{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </p>
      ) : tracks.length === 0 ? (
        <p>—</p>
      ) : (
        <ul className="mt-1 max-h-64 overflow-y-auto text-body [container-type:inline-size]" aria-label={`${genreName} ${trackNoun.plural}`}>
          {tracks.map((track, index) => {
            const label = track.artists?.length
              ? `${track.title} — ${track.artists.map((artist) => artist.name).join(", ")}`
              : track.title;
            const isCurrent = playerTrackObject?.track.id === track.uuid;
            const isPlaying = isCurrent && playState === PlayStates.PLAYING;
            const text = (
              <span className={TEXT_CELL}>
                <span className={TITLE_CELL}>
                  {renderSongLink ? (
                    renderSongLink(track)
                  ) : isSong(track) ? (
                    <MusicBrainzRecordingLink song={track} className="hover:underline focus-visible:underline">
                      {track.title}
                    </MusicBrainzRecordingLink>
                  ) : (
                    track.title
                  )}
                </span>
                {track.artists?.length ? <span className={SEPARATOR}>{" — "}</span> : null}
                <span className={COLUMN_CELL}>
                  {track.artists?.length ? (
                    <ArtistNames artists={track.artists} renderArtistLink={renderArtistLink} />
                  ) : null}
                </span>
                {track.album && <span className={ALBUM_CELL}>{track.album.name}</span>}
              </span>
            );
            const leading = renderSongLeading?.(track, index);
            const actions = renderSongActions?.(track);
            const isUnplayable = isSong(track) && songUnplayableReason(track) !== null;
            if (isUnplayable) {
              return (
                <li key={track.uuid} className="flex min-h-8 items-center gap-1 px-1 opacity-50">
                  {leading}
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    aria-label={label}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-0 cursor-not-allowed"
                  >
                    <FaPlay size={10} />
                  </button>
                  {text}
                  {actions}
                </li>
              );
            }
            return (
              <li
                key={track.uuid}
                className={`group flex min-h-8 items-center gap-1 rounded px-1 hover:bg-[var(--color-neutral-100)] ${isCurrent ? "font-medium text-[var(--color-primary)]" : ""}`}
              >
                {leading}
                <button
                  type="button"
                  aria-label={`${isPlaying ? "Pause" : "Play"} ${label}`}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full cursor-pointer group-hover:opacity-100 focus-visible:opacity-100 ${isCurrent && playState !== PlayStates.STOPPED ? "opacity-100" : "opacity-0 [@media(pointer:coarse)]:opacity-100"}`}
                  onClick={() => (isCurrent ? handlePlayPauseAction() : play(track.uuid))}
                >
                  {isCurrent && playState === PlayStates.LOADING ? (
                    <RingLoader size={10} />
                  ) : isPlaying ? (
                    <FaPause size={10} />
                  ) : (
                    <FaPlay size={10} />
                  )}
                </button>
                {text}
                {actions}
              </li>
            );
          })}
          {hasNextPage && <li ref={setSentinel} aria-hidden="true" className="h-4" />}
        </ul>
      )}
      </div>
    </PanelSection>
  );
}
