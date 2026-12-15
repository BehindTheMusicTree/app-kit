"use client";

import type { ComponentProps, ReactNode } from "react";

import {
  genreMusicCount,
  type CriteriaOverview,
  type GenreScope,
  type GenreUuid,
} from "@behindthemusictree/app-kit/genre-tree";

import GenreActionBand from "./GenreActionBand";
import GenrePlayActions, { type GenrePlayDetail } from "./GenrePlayActions";
import { GenreDetailExtras, type GenreDetailExtrasProps } from "./GenreDetailExtras";
import type { GenreSelectionPlayback } from "./playlist-tree/useGenreSelectionPlayback";

export type GenreInfoPanelBodyProps<O extends CriteriaOverview> = {
  /** genre-tree-view's toolbar section, rendered first. */
  toolbar?: ReactNode;
  family: ReactNode;
  genreUuid: GenreUuid;
  /** The genre's play counts; null while they load, so the play actions and the playable state are not read as zero. */
  playDetail: GenrePlayDetail | null;
  /** The track list's coverage, from the catalogue: known with the detail, before the playable counts load. */
  selection?: GenreDetailExtrasProps<O>["selection"];
  wikidataId?: string | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  playback: GenreSelectionPlayback;
  /** Action band props other than play, which the body derives from `playback` and `catalogue`. */
  band: Omit<ComponentProps<typeof GenreActionBand>, "playActions">;
  extras?: Omit<
    GenreDetailExtrasProps<O>,
    "family" | "genreUuid" | "genreName" | "selection" | "playable" | "wikidataId" | "scope" | "getBackendBaseUrl"
  >;
};

/** The body of a genre's info panel: action band, then the genre's overview, family and tracks.
 * Shared by the tree's panel and the standalone GenreDetailPanel. */
export function GenreInfoPanelBody<O extends CriteriaOverview>({
  toolbar,
  family,
  genreUuid,
  playDetail,
  selection,
  wikidataId,
  scope,
  getBackendBaseUrl,
  playback,
  band,
  extras,
}: GenreInfoPanelBodyProps<O>) {
  const genreName = band.node.name;
  const playActions = playDetail ? (
    <GenrePlayActions genre={{ uuid: genreUuid, name: genreName }} detail={playDetail} playback={playback} />
  ) : undefined;
  const playCount = playDetail === null ? null : "genreOnlyTracksCount" in playDetail ? genreMusicCount(playDetail) : playDetail.tracksCount;
  return (
    <>
      {toolbar}
      <GenreActionBand {...band} playActions={playActions} />
      <GenreDetailExtras<O>
        {...extras}
        key={genreUuid}
        family={family}
        genreUuid={genreUuid}
        genreName={genreName}
        selection={selection}
        playable={playCount === null ? undefined : playCount > 0}
        wikidataId={wikidataId}
        scope={scope}
        getBackendBaseUrl={getBackendBaseUrl}
      />
    </>
  );
}
