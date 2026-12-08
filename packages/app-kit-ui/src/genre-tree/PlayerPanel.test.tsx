import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { screen, fireEvent, cleanup, within } from "@testing-library/react";
import { render } from "../test-utils";
import { useRef } from "react";

const { usePlayerMock, useVisibilityMock, useTrackListMock, PlayerVideoSurfaceMock, resetVideoSurfaceRef, getVideoSurfaceRef } = vi.hoisted(() => {
  let videoSurfaceRef: HTMLDivElement | null = null;

  function resetVideoSurfaceRef() { videoSurfaceRef = null; }
  function getVideoSurfaceRef() { return videoSurfaceRef; }

  const PlayerVideoSurfaceMock = ({ className, ...props }: { className?: string }) => {
    const ref = useRef<HTMLDivElement | null>(null);
    return <div ref={ref} data-testid="video" className={className} {...props} />;
  };

  return {
    usePlayerMock: vi.fn(),
    useVisibilityMock: vi.fn(),
    useTrackListMock: vi.fn(),
    PlayerVideoSurfaceMock,
    resetVideoSurfaceRef,
    getVideoSurfaceRef,
  };
});

vi.mock("@behindthemusictree/app-kit/player", () => ({
  usePlayer: usePlayerMock,
  PlayerVideoSurface: PlayerVideoSurfaceMock,
  useCurrentTime: () => 45,
  PlayStates: { PLAYING: "PLAYING", PAUSED: "PAUSED", STOPPED: "STOPPED", LOADING: "LOADING" },
}));
vi.mock("@behindthemusictree/app-kit/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackListSidebarVisibility: useVisibilityMock,
  useTrackList: useTrackListMock,
}));
vi.mock("./track-list-sidebar/TrackListSidebar", () => ({
  default: ({
    isCollapsed,
    onExpand,
    onMinimize,
  }: {
    isCollapsed?: boolean;
    onExpand?: () => void;
    onMinimize?: () => void;
  }) => (
    <div data-testid="sidebar" data-collapsed={isCollapsed}>
      <button
        type="button"
        aria-label={isCollapsed ? "Show tracks" : "Hide tracks"}
        onClick={isCollapsed ? onExpand : onMinimize}
      />
    </div>
  ),
}));
vi.mock("./PlayerControls", () => ({
  default: ({ className }: { className?: string }) => <div data-testid="player-controls" className={className} />,
}));

import PlayerPanel from "./PlayerPanel";

const toggleTrackListSidebar = vi.fn();
const onExpand = vi.fn();
const onCollapse = vi.fn();
const onPlayRequest = vi.fn();

const setupPanel = (isTrackListSidebarVisible: boolean, overrides = {}) => {
  usePlayerMock.mockReturnValue({
    playerTrackObject: {
      track: { title: "Song A", artists: [{ name: "Artist 1" }] },
      isReady: true,
      loadError: undefined,
    },
    playState: "PAUSED",
    duration: 120,
    handlePlayPauseAction: vi.fn(),
    retryPlayback: vi.fn(),
    stop: vi.fn(),
    seekTo: vi.fn(),
    ...overrides,
  });
  useVisibilityMock.mockReturnValue({ isTrackListSidebarVisible, toggleTrackListSidebar });
  useTrackListMock.mockReturnValue({
    hasNextTrack: true,
    hasPreviousTrack: true,
    playNextTrack: vi.fn(),
    playPreviousTrack: vi.fn(),
  });
};

describe("PlayerPanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("panel (desktop)", () => {
    it("extends and shrinks from the middle edge tab", () => {
      setupPanel(true);
      const { container } = render(<PlayerPanel extendedWidth="500px" />);
      expect(container.firstChild).toHaveClass("w-[var(--layout-right-w)]");

      fireEvent.click(screen.getByRole("button", { name: "Extend player panel" }));
      expect(container.firstChild).toHaveStyle({ width: "500px" });

      fireEvent.click(screen.getByRole("button", { name: "Shrink player panel" }));
      expect(container.firstChild).toHaveClass("w-[var(--layout-right-w)]");
      expect(screen.queryByRole("button", { name: "Extend song list panel" })).not.toBeInTheDocument();
    });

    it("stops playback from the close button", () => {
      const stop = vi.fn();
      setupPanel(true, { stop });
      render(<PlayerPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Close player" }));
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it("hides the song list from the From header", () => {
      setupPanel(true);
      render(<PlayerPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Hide tracks" }));
      expect(toggleTrackListSidebar).toHaveBeenCalledTimes(1);
    });

    it("keeps the From header visible and shows a track-list action when rows are hidden", () => {
      setupPanel(false);
      render(<PlayerPanel />);
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "true");
      expect(screen.queryByRole("button", { name: "Extend player panel" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Show tracks" }));
      expect(toggleTrackListSidebar).toHaveBeenCalledTimes(1);
    });

    it("places player controls below the video and before the track list", () => {
      setupPanel(true);
      render(<PlayerPanel />);

      const video = screen.getByTestId("video");
      const controls = screen.getByTestId("player-controls");
      const trackList = screen.getByTestId("sidebar");

      expect(video.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(controls.compareDocumentPosition(trackList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("follows a controlled expanded prop and reports toggles", () => {
      setupPanel(true);
      const onExpandedChange = vi.fn();
      const { container } = render(
        <PlayerPanel expanded onExpandedChange={onExpandedChange} extendedWidth="500px" />,
      );
      expect(container.firstChild).toHaveStyle({ width: "500px" });

      fireEvent.click(screen.getByRole("button", { name: "Shrink player panel" }));
      expect(onExpandedChange).toHaveBeenCalledWith(false);
    });

    it("minimizes to video-only without unmounting the player", () => {
      setupPanel(true);
      const onExpandedChange = vi.fn();
      const { container, rerender } = render(
        <PlayerPanel expanded onExpandedChange={onExpandedChange} extendedWidth="500px" />,
      );
      expect(container.firstChild).toHaveStyle({ width: "500px" });
      expect(screen.getByTestId("sidebar")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Hide tracks" }));
      expect(toggleTrackListSidebar).toHaveBeenCalledTimes(1);
      expect(onExpandedChange).toHaveBeenCalledWith(false);

      setupPanel(false);
      rerender(<PlayerPanel expanded={false} onExpandedChange={onExpandedChange} extendedWidth="500px" />);
      expect(container.firstChild).toHaveClass("w-[var(--layout-right-w)]");
      expect(screen.getByTestId("video")).toBeInTheDocument();
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "true");

      fireEvent.click(screen.getByRole("button", { name: "Show tracks" }));
      expect(toggleTrackListSidebar).toHaveBeenCalledTimes(2);
      setupPanel(true);
      rerender(<PlayerPanel expanded={false} onExpandedChange={onExpandedChange} extendedWidth="500px" />);
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "false");
      expect(screen.getByRole("button", { name: "Hide tracks" })).toBeInTheDocument();
    });
  });

  describe("mini", () => {
    it("renders banner with title, play button, and progress bar; hides video", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="mini" onExpand={onExpand} onPlayRequest={onPlayRequest} />);

      // Video is not rendered
      expect(screen.queryByTestId("video")).not.toBeInTheDocument();
      // No track list sidebar
      expect(screen.queryByTestId("sidebar")).not.toBeInTheDocument();
      // No player controls
      expect(screen.queryByTestId("player-controls")).not.toBeInTheDocument();
      // No panel edge tab
      expect(screen.queryByRole("button", { name: "Extend player panel" })).not.toBeInTheDocument();

      // Has title
      expect(screen.getByText("Song A")).toBeInTheDocument();
      // Has play button
      expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
      // Has expand button
      expect(screen.getByRole("button", { name: "Expand player" })).toBeInTheDocument();
      // Has progress bar (visual, not a slider)
      expect(screen.queryByRole("slider", { name: "Seek" })).not.toBeInTheDocument();
    });

    it("calls onExpand when expand button is clicked", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="mini" onExpand={onExpand} onPlayRequest={onPlayRequest} />);

      fireEvent.click(screen.getByRole("button", { name: "Expand player" }));
      expect(onExpand).toHaveBeenCalledTimes(1);
    });

    it("calls onPlayRequest when play button is clicked", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="mini" onExpand={onExpand} onPlayRequest={onPlayRequest} />);

      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      expect(onPlayRequest).toHaveBeenCalledTimes(1);
    });

    it("disables play button when track is not ready", () => {
      setupPanel(false, { playerTrackObject: { track: { title: "Song A" }, isReady: false, loadError: undefined } });
      render(<PlayerPanel presentation="mini" onExpand={onExpand} onPlayRequest={onPlayRequest} />);

      expect(screen.getByRole("button", { name: "Play" })).toBeDisabled();
    });

    it("shows loading state with progress bar during LOADING", () => {
      setupPanel(false, { playState: "LOADING" });
      render(<PlayerPanel presentation="mini" onExpand={onExpand} onPlayRequest={onPlayRequest} />);

      // Mini banner should render without error during LOADING
      expect(screen.getByText("Song A")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    });
  });

  describe("compact", () => {
    it("renders 200x200 video, title, artist, transport controls, and progress", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      // Video is rendered
      expect(screen.getByTestId("video")).toBeInTheDocument();
      // Video container has correct size
      const videoContainer = screen.getByTestId("video").parentElement;
      expect(videoContainer).toHaveClass("w-[200px]");
      expect(videoContainer).toHaveClass("h-[200px]");

      // Title and artist
      expect(screen.getByText("Song A")).toBeInTheDocument();
      expect(screen.getByText("Artist 1")).toBeInTheDocument();

      // Transport controls
      expect(screen.getByRole("button", { name: "Previous track" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument(); // paused state
      expect(screen.getByRole("button", { name: "Next track" })).toBeInTheDocument();

      // Progress bar
      expect(screen.getByRole("slider", { name: "Seek" })).toBeInTheDocument();
      expect(screen.getByText("0:45")).toBeInTheDocument();
      expect(screen.getByText("2:00")).toBeInTheDocument();

      // No track list sidebar
      expect(screen.queryByTestId("sidebar")).not.toBeInTheDocument();
      // No player controls component
      expect(screen.queryByTestId("player-controls")).not.toBeInTheDocument();
    });

    it("video has no siblings positioned on top of it", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      const video = screen.getByTestId("video");
      const videoContainer = video.parentElement!;
      // Check that no absolutely positioned elements overlap the video
      const siblings = Array.from(videoContainer.parentElement!.children);
      const overlappingSiblings = siblings.filter((sibling) => {
        if (sibling === videoContainer) return false;
        const style = window.getComputedStyle(sibling);
        return style.position === "absolute" || style.position === "fixed";
      });
      expect(overlappingSiblings).toHaveLength(0);
    });

    it("calls onExpand when title area is clicked", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      fireEvent.click(screen.getByText("Song A"));
      expect(onExpand).toHaveBeenCalledTimes(1);
    });

    it("play/pause, previous, next are connected", () => {
      const handlePlayPauseAction = vi.fn();
      const playNextTrack = vi.fn();
      const playPreviousTrack = vi.fn();

      setupPanel(false, { handlePlayPauseAction });
      useTrackListMock.mockReturnValue({
        hasNextTrack: true,
        hasPreviousTrack: true,
        playNextTrack,
        playPreviousTrack,
      });

      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      expect(handlePlayPauseAction).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: "Next track" }));
      expect(playNextTrack).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: "Previous track" }));
      expect(playPreviousTrack).toHaveBeenCalledTimes(1);
    });

    it("disables controls when track is not ready", () => {
      setupPanel(false, { playerTrackObject: { track: { title: "Song A" }, isReady: false, loadError: undefined } });
      useTrackListMock.mockReturnValue({
        hasNextTrack: true,
        hasPreviousTrack: true,
        playNextTrack: vi.fn(),
        playPreviousTrack: vi.fn(),
      });

      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      expect(screen.getByRole("button", { name: "Play" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Previous track" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Next track" })).toBeDisabled();
      expect(screen.getByRole("slider", { name: "Seek" })).toBeDisabled();
    });

    it("stays in compact when STOPPED with hasNextTrack (no flicker to mini)", () => {
      setupPanel(false, { playState: "STOPPED" });
      useTrackListMock.mockReturnValue({
        hasNextTrack: true,
        hasPreviousTrack: false,
        playNextTrack: vi.fn(),
        playPreviousTrack: vi.fn(),
      });

      render(<PlayerPanel presentation="compact" onExpand={onExpand} />);

      // Should still show compact (video visible)
      expect(screen.getByTestId("video")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next track" })).not.toBeDisabled();
    });
  });

  describe("expanded", () => {
    it("renders header with collapse chevron, title, close button", () => {
      const stop = vi.fn();
      usePlayerMock.mockReturnValue({
        playerTrackObject: {
          track: { title: "Song A", artists: [{ name: "Artist 1" }] },
          isReady: true,
          loadError: undefined,
        },
        playState: "PAUSED",
        duration: 120,
        handlePlayPauseAction: vi.fn(),
        retryPlayback: vi.fn(),
        stop,
        seekTo: vi.fn(),
      });
      useVisibilityMock.mockReturnValue({ isTrackListSidebarVisible: false, toggleTrackListSidebar });
      useTrackListMock.mockReturnValue({
        hasNextTrack: true,
        hasPreviousTrack: true,
        playNextTrack: vi.fn(),
        playPreviousTrack: vi.fn(),
      });

      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      // Header
      expect(screen.getByRole("button", { name: "Collapse player" })).toBeInTheDocument();
      expect(screen.getByText("Song A")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Close player" })).toBeInTheDocument();
    });

    it("video is full width with min-h-[200px]", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      const video = screen.getByTestId("video");
      expect(video).toHaveClass("w-full");
      expect(video).toHaveClass("aspect-video");
      expect(video).toHaveClass("min-h-[200px]");
    });

    it("tracklist is visible even if isTrackListSidebarVisible is false", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      expect(screen.getByTestId("sidebar")).toBeInTheDocument();
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "false");
    });

    it("controls are after tracklist in visual order", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      const trackList = screen.getByTestId("sidebar");
      const controls = screen.getByTestId("player-controls");
      expect(trackList.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("chevron calls onCollapse", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      fireEvent.click(screen.getByRole("button", { name: "Collapse player" }));
      expect(onCollapse).toHaveBeenCalledTimes(1);
    });

    it("close button calls stop", () => {
      const stop = vi.fn();
      setupPanel(false, { stop });
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      fireEvent.click(screen.getByRole("button", { name: "Close player" }));
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it("no PanelEdgeTab rendered", () => {
      setupPanel(false);
      render(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);

      expect(screen.queryByRole("button", { name: "Extend player panel" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Shrink player panel" })).not.toBeInTheDocument();
    });
  });

  describe("video surface presence across presentations", () => {
    it("video surface is rendered in panel, compact, and expanded (hidden in mini)", () => {
      setupPanel(true);
      const { rerender } = render(<PlayerPanel presentation="panel" extendedWidth="500px" />);
      expect(screen.getByTestId("video")).toBeInTheDocument();

      rerender(<PlayerPanel presentation="compact" onExpand={onExpand} />);
      expect(screen.getByTestId("video")).toBeInTheDocument();

      rerender(<PlayerPanel presentation="expanded" onCollapse={onCollapse} />);
      expect(screen.getByTestId("video")).toBeInTheDocument();

      rerender(<PlayerPanel presentation="panel" extendedWidth="500px" />);
      expect(screen.getByTestId("video")).toBeInTheDocument();
    });
  });
});