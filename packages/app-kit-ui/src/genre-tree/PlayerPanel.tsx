"use client";

import { useEffect, useState } from "react";
import { X, ChevronDown, Play } from "lucide-react";
import { twMerge } from "tailwind-merge";
import {
  usePlayer,
  PlayerVideoSurface,
  PlayStates,
  useCurrentTime,
} from "@behindthemusictree/app-kit/player";
import {
  useTrackListSidebarVisibility,
  type RenderArtistLink,
  type RenderSongLink,
} from "@behindthemusictree/app-kit/genre-tree";
import { useTrackList } from "@behindthemusictree/app-kit/genre-tree";
import { IconButton, PanelEdgeTab } from "@behindthemusictree/ui";
import PlayerControls from "./PlayerControls";
import TrackListSidebar from "./track-list-sidebar/TrackListSidebar";

export type MobilePresentation = "panel" | "mini" | "compact" | "expanded";

export interface PlayerPanelProps {
  className?: string;
  /** Hidden via CSS, never unmounted, so the video keeps playing while the host hides the panel. */
  isVisible?: boolean;
  /** Controlled extended state; uncontrolled when omitted. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Width once extended, e.g. to stop short of a left-hand detail panel. */
  extendedWidth?: string;
  /** Presentation mode: "panel" (desktop right-hand), "mini" (banner), "compact" (200x200 video + info), "expanded" (full-height). */
  presentation?: MobilePresentation;
  /** Called when the info area of mini/compact is tapped to expand to full screen. */
  onExpand?: () => void;
  /** Called when the play button in the mini banner is pressed. */
  onPlayRequest?: () => void;
  /** Called when the chevron in the expanded header is pressed to collapse. */
  onCollapse?: () => void;
  renderArtistLink?: RenderArtistLink;
  /** When set, song titles in the tracklist render through it (e.g. open the song panel). */
  renderSongLink?: RenderSongLink;
}

const PANEL_ID = "player-panel";

// Spans the center and right columns.
const DEFAULT_EXTENDED_WIDTH =
  "calc(100vw - var(--layout-center-left) - var(--layout-gutter))";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function PlayerPanel({
  className,
  isVisible = true,
  expanded,
  onExpandedChange,
  extendedWidth = DEFAULT_EXTENDED_WIDTH,
  presentation = "panel",
  onExpand,
  onPlayRequest,
  onCollapse,
  renderArtistLink,
  renderSongLink,
}: PlayerPanelProps) {
  const {
    playerTrackObject,
    retryPlayback,
    stop,
    playState,
    handlePlayPauseAction,
    duration,
    seekTo,
  } = usePlayer();
  const { toggleTrackListSidebar, isTrackListSidebarVisible } =
    useTrackListSidebarVisibility();
  const { hasNextTrack, hasPreviousTrack, playNextTrack, playPreviousTrack } = useTrackList();
  const currentTime = useCurrentTime();
  const [lastLoadedTrackTitle, setLastLoadedTrackTitle] = useState("");
  const loadedTrackTitle = playerTrackObject?.track.title;
  useEffect(() => {
    if (loadedTrackTitle) setLastLoadedTrackTitle(loadedTrackTitle);
  }, [loadedTrackTitle]);
  const [uncontrolledExtended, setUncontrolledExtended] = useState(false);
  const isExtendRequested = expanded ?? uncontrolledExtended;
  const setIsExtendRequested = (next: boolean) => {
    setUncontrolledExtended(next);
    onExpandedChange?.(next);
  };
  const isExtended = isExtendRequested && isTrackListSidebarVisible;
  const hideSongList = () => {
    setIsExtendRequested(false);
    if (isTrackListSidebarVisible) toggleTrackListSidebar();
  };

  const isMini = presentation === "mini";
  const isCompact = presentation === "compact";
  const isExpanded = presentation === "expanded";
  const isPanel = presentation === "panel";

  const isReady = !!playerTrackObject?.isReady && !playerTrackObject?.loadError;
  const isPlaying = playState === PlayStates.PLAYING;
  const isBusy = playState === PlayStates.LOADING;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrentTime = Number.isFinite(currentTime)
    ? Math.max(0, Math.min(currentTime, safeDuration))
    : 0;

  const tabEdge =
    isTrackListSidebarVisible && isExtended
      ? {
          label: "Shrink player panel",
          onClick: () => setIsExtendRequested(false),
          expanded: true,
        }
      : null;
  const tabCenter =
    isTrackListSidebarVisible && !isExtended
      ? {
          label: "Extend player panel",
          onClick: () => setIsExtendRequested(true),
          expanded: false,
        }
      : null;

  const renderMiniBanner = () => (
    <div className="flex h-14 w-full items-center gap-2 px-3 bg-zinc-950 text-zinc-100 rounded-t-[var(--radius-panel,1rem)] shadow-[0_1px_2px_rgba(0,0,0,0.5),0_2px_6px_2px_rgba(0,0,0,0.3)]">
      <button
        type="button"
        aria-label="Expand player"
        onClick={onExpand}
        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0 truncate text-sm font-semibold">
          {loadedTrackTitle || lastLoadedTrackTitle}
        </div>
        <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-zinc-400" />
      </button>
      <button
        type="button"
        aria-label="Play"
        onClick={onPlayRequest}
        disabled={!isReady}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Play aria-hidden="true" className="h-4 w-4" fill="currentColor" />
      </button>
      {safeDuration > 0 && (
        <div className="h-[2px] flex-1 bg-zinc-700 relative overflow-hidden">
          <div
            className="h-full bg-white"
            style={{ width: `${(safeCurrentTime / safeDuration) * 100}%` }}
          />
        </div>
      )}
    </div>
  );

  const renderCompact = () => (
    <div className="flex w-full min-w-0 flex-col gap-2 overflow-clip px-3 py-2 bg-zinc-950 text-zinc-100 rounded-t-[var(--radius-panel,1rem)] shadow-[0_1px_2px_rgba(0,0,0,0.5),0_2px_6px_2px_rgba(0,0,0,0.3)]">
      <div className="flex min-w-0 gap-3">
      <div className="relative shrink-0 w-[200px] h-[200px] bg-black rounded-[var(--radius-panel,1rem)] overflow-hidden">
        <PlayerVideoSurface className="size-full" />
        {playerTrackObject?.loadError && (
          <span className="absolute bottom-2 left-2 right-2 text-xs text-red-400">
            {playerTrackObject.loadError}
            <button type="button" className="ml-2 underline" onClick={() => { void retryPlayback(); }}>Retry</button>
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-label="Expand player"
          onClick={onExpand}
          className="w-full text-left"
        >
          <div className="truncate text-sm font-semibold">
            {loadedTrackTitle || lastLoadedTrackTitle}
          </div>
          {playerTrackObject?.track.artists && (
            <div className="truncate text-xs text-zinc-400">
              {playerTrackObject.track.artists.map((a) => a.name).join(", ")}
            </div>
          )}
        </button>
      </div>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="Previous track"
            title="Previous track"
            disabled={!isReady || !hasPreviousTrack}
            onClick={playPreviousTrack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5-6l8.5 6-8.5 6V6z"/></svg>
          </button>
          <button
            type="button"
            aria-label={isPlaying ? "Pause" : "Play"}
            title={isPlaying ? "Pause" : "Play"}
            disabled={!isReady}
            onClick={handlePlayPauseAction}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isPlaying ? (
              <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
            ) : (
              <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
            )}
          </button>
          <button
            type="button"
            aria-label="Next track"
            title="Next track"
            disabled={!isReady || !hasNextTrack}
            onClick={playNextTrack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 18l8.5-6-8.5-6V18zM16 6h2v12h-2z"/></svg>
          </button>
        </div>
        {safeDuration > 0 && (
          <div className="flex min-w-0 flex-1 items-center gap-1 text-xs tabular-nums text-zinc-400">
            <span aria-label="Elapsed time">{formatTime(safeCurrentTime)}</span>
            <input
              aria-label="Seek"
              className="h-1 min-w-0 flex-1 cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-40"
              type="range"
              min={0}
              max={safeDuration}
              step={0.1}
              value={safeCurrentTime}
              disabled={!isReady || safeDuration <= 0}
              onChange={(event) => seekTo(Number(event.currentTarget.value))}
            />
            <span aria-label="Duration">{formatTime(safeDuration)}</span>
          </div>
        )}
      </div>
    </div>
  );

  const renderExpanded = () => (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-100">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 p-2">
        <button
          type="button"
          aria-label="Collapse player"
          onClick={onCollapse}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-zinc-800"
        >
          <ChevronDown aria-hidden="true" className="h-5 w-5" />
        </button>
        <span className="min-w-0 truncate text-sm font-semibold flex-1 text-center">
          {loadedTrackTitle || lastLoadedTrackTitle}
        </span>
        {playerTrackObject && (
          <IconButton aria-label="Close player" onClick={stop}>
            <X aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        )}
      </div>
      <div className="relative w-full shrink-0 flex-1 min-h-0">
        <PlayerVideoSurface className="w-full aspect-video min-h-[200px] bg-black" />
        {playerTrackObject?.loadError && (
          <span className="absolute bottom-2 left-2 right-2 text-xs text-red-400">
            {playerTrackObject.loadError}
            <button type="button" className="ml-2 underline" onClick={() => { void retryPlayback(); }}>Retry</button>
          </span>
        )}
      </div>
      <TrackListSidebar
        layout="inline"
        isCollapsed={false}
        className={twMerge(
          "min-h-0 min-w-0 flex-1 overflow-auto",
          "border-t border-zinc-800",
        )}
        renderArtistLink={renderArtistLink}
        renderSongLink={renderSongLink}
      />
      <PlayerControls className="border-t border-zinc-800" />
    </div>
  );

  const renderPanel = () => (
    <div
      id={PANEL_ID}
      className={twMerge(
        "fixed right-[var(--layout-gutter)] top-[var(--layout-band-top)] z-40 max-h-[calc(100vh-var(--layout-band-top)-3.5rem)]",
        !isExtended && "w-[var(--layout-right-w)]",
        isTrackListSidebarVisible &&
          "h-[calc(100vh-var(--layout-band-top)-3.5rem)]",
        !isVisible && "hidden",
        className,
      )}
      style={isExtended ? { width: extendedWidth } : undefined}
    >
      <PanelEdgeTab
        side="right"
        edge={tabEdge}
        center={tabCenter}
        controls={PANEL_ID}
        className="absolute right-full top-1/2 -translate-y-1/2"
      />
      <div
        className={twMerge(
          "flex h-full max-h-[inherit] overflow-hidden rounded-[var(--radius-panel,1rem)] bg-zinc-950 text-zinc-100 shadow-[0_1px_2px_rgba(0,0,0,0.5),0_2px_6px_2px_rgba(0,0,0,0.3)]",
          isExtended ? "flex-row" : "flex-col",
        )}
      >
        <div className="flex w-[var(--layout-right-w)] shrink-0 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 p-2">
            <span className="min-w-0 truncate text-sm font-semibold">
              {loadedTrackTitle || lastLoadedTrackTitle}
            </span>
            {playerTrackObject && (
              <IconButton aria-label="Close player" onClick={stop}>
                <X aria-hidden="true" className="h-4 w-4" />
              </IconButton>
            )}
          </div>
          <div className="relative w-full shrink-0">
            <PlayerVideoSurface className="aspect-video w-full bg-black" />
            {playerTrackObject?.loadError && (
              <span className="absolute bottom-2 left-2 right-2 text-xs text-red-400">
                {playerTrackObject.loadError}
                <button type="button" className="ml-2 underline" onClick={() => { void retryPlayback(); }}>Retry</button>
              </span>
            )}
          </div>
          <PlayerControls />
        </div>
        <TrackListSidebar
          layout="inline"
          isCollapsed={!isTrackListSidebarVisible}
          onExpand={toggleTrackListSidebar}
          onMinimize={hideSongList}
          className={twMerge(
            "min-h-0 min-w-0 flex-1",
            isExtended && "border-l border-zinc-800",
          )}
          renderArtistLink={renderArtistLink}
          renderSongLink={renderSongLink}
        />
      </div>
    </div>
  );

  if (isPanel) return renderPanel();

  return (
    <div
      id={PANEL_ID}
      data-presentation={presentation}
      className={twMerge("fixed", !isVisible && "hidden", className)}
    >
      {isMini ? renderMiniBanner() : isCompact ? renderCompact() : renderExpanded()}
    </div>
  );
}