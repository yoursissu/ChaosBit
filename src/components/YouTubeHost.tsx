import { useEffect, useRef } from "react";

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement | string, opts: Record<string, unknown>) => {
        destroy: () => void;
        loadVideoById: (id: string) => void;
        playVideo: () => void;
        pauseVideo: () => void;
      };
      PlayerState?: Record<string, number>;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;
function loadApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function YouTubeHost({ videoId, onEnded }: { videoId: string | null; onEnded?: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<{ destroy: () => void; loadVideoById: (id: string) => void; playVideo?: () => void } | null>(null);
  const currentIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadApi();
      if (cancelled || !containerRef.current) return;
      if (!playerRef.current) {
        playerRef.current = new window.YT!.Player(containerRef.current, {
          width: "100%",
          height: "100%",
          videoId: videoId ?? undefined,
          playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1 },
          events: {
            onStateChange: (e: { data: number }) => {
              if (e.data === 0) onEnded?.();
            },
          },
        });
        currentIdRef.current = videoId;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onEnded]);

  useEffect(() => {
    if (!playerRef.current || !videoId || videoId === currentIdRef.current) return;
    try {
      playerRef.current.loadVideoById(videoId);
      playerRef.current.playVideo?.();
      currentIdRef.current = videoId;
    } catch {
      /* ignore */
    }
  }, [videoId]);

  useEffect(() => {
    return () => {
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
    };
  }, []);

  return (
    <div ref={containerRef} className="yt-player" style={{ width: "100%", aspectRatio: "16/9", background: "#000" }} />
  );
}