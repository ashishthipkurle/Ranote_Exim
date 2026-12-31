"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ChevronsRight, X } from "lucide-react";
import type { HomeAdVideoDTO } from "@/lib/types";

interface AdVideoSpotlightProps {
  initialVideos?: HomeAdVideoDTO[];
}

export default function AdVideoSpotlight({
  initialVideos = [],
}: AdVideoSpotlightProps) {
  const pathname = usePathname();
  const [videos, setVideos] = useState<HomeAdVideoDTO[]>(initialVideos);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLandscape, setIsLandscape] = useState(false);
  const [isHidden, setIsHidden] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);

  // Always open the floating ad screen whenever the user comes back to the home page
  useEffect(() => {
    if (pathname === "/") {
      setIsHidden(false);
    }
  }, [pathname]);

  // Sync latest active ad videos so admin uploads reflect without waiting for cache
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/ad-videos?t=${Date.now()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.videos)) {
          setVideos(data.videos);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const safeIndex = videos.length > 0 ? activeIndex % videos.length : 0;
  const currentAd = videos[safeIndex] || null;

  const nextAd = useMemo(() => {
    if (videos.length <= 1) return null;
    return videos[(safeIndex + 1) % videos.length];
  }, [videos, safeIndex]);

  const attemptPlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || isHidden) return;
    el.muted = true;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {});
    }
  }, [isHidden]);

  // Pause cleanly while tucked into the left edge; resume playback when shown or returning to tab
  useEffect(() => {
    if (!currentAd) return;
    const el = videoRef.current;
    if (isHidden) {
      el?.pause();
      return;
    }

    attemptPlay();

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !isHidden) {
        attemptPlay();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [currentAd, isHidden, attemptPlay]);

  const handleNext = useCallback(() => {
    if (videos.length <= 1) {
      const el = videoRef.current;
      if (el && !isHidden) {
        el.currentTime = 0;
        attemptPlay();
      }
      return;
    }
    setActiveIndex((prev) => (prev + 1) % videos.length);
  }, [videos.length, isHidden, attemptPlay]);

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      setIsLandscape(el.videoWidth > el.videoHeight);
    }
  };

  if (videos.length === 0 || !currentAd) {
    return null;
  }

  const isExternalCta =
    currentAd.ctaLink?.startsWith("http://") ||
    currentAd.ctaLink?.startsWith("https://");

  return (
    <>
      {/* ─── Left-Edge 2-Arrow Expand Node (shown when video is hidden) ─── */}
      {isHidden && (
        <button
          type="button"
          onClick={() => setIsHidden(false)}
          aria-label="Show floating ad video"
          title="Show ad video"
          className="fixed bottom-6 left-0 z-40 h-12 pl-2 pr-3 rounded-r-2xl bg-black/85 hover:bg-black border border-l-0 border-[#C4912A]/60 text-[#EBC964] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.7)] backdrop-blur-md flex items-center justify-center hover:pl-3.5 transition-all duration-200"
        >
          <ChevronsRight className="w-5 h-5 stroke-[2.5]" />
        </button>
      )}

      {/* ─── Floating Ad Screen Card ─── */}
      <aside
        id="landing-ads"
        aria-label="Featured Campaign Video"
        aria-hidden={isHidden}
        className={`fixed bottom-4 left-4 sm:bottom-5 sm:left-5 md:bottom-6 md:left-6 z-40 transition-all duration-300 ease-out ${
          isHidden
            ? "-translate-x-[calc(100%+2.5rem)] opacity-0 pointer-events-none"
            : "translate-x-0 opacity-100 pointer-events-none"
        }`}
      >
        <div className="relative inline-block overflow-hidden rounded-2xl bg-black border border-[#C4912A]/45 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)] ring-1 ring-white/10">
          {/* Top-right Hide Button */}
          <button
            type="button"
            onClick={() => setIsHidden(true)}
            aria-label="Hide floating ad video"
            title="Hide"
            className="absolute top-2.5 right-2.5 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/65 hover:bg-black/90 border border-white/20 text-white/85 hover:text-white backdrop-blur-md flex items-center justify-center transition-colors pointer-events-auto shadow-md"
          >
            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
          </button>

          <video
            ref={videoRef}
            key={currentAd.id}
            src={currentAd.videoUrl}
            autoPlay
            muted
            playsInline
            loop={videos.length === 1}
            disablePictureInPicture
            disableRemotePlayback
            controlsList="nodownload nofullscreen noremoteplayback"
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={handleLoadedMetadata}
            onEnded={handleNext}
            onError={() => {
              if (videos.length > 1) handleNext();
            }}
            className={`block w-auto h-auto max-h-[44vh] sm:max-h-[54vh] md:max-h-[60vh] lg:max-h-[64vh] pointer-events-none select-none ${
              isLandscape
                ? "max-w-[260px] sm:max-w-[360px] md:max-w-[440px] lg:max-w-[500px] xl:max-w-[560px]"
                : "max-w-[175px] sm:max-w-[240px] md:max-w-[285px] lg:max-w-[320px] xl:max-w-[360px]"
            }`}
          />

          {/* Hidden next-ad preloader for seamless loop transition */}
          {nextAd && (
            <video
              key={`preload-${nextAd.id}`}
              src={nextAd.videoUrl}
              preload="auto"
              muted
              className="hidden"
              aria-hidden="true"
            />
          )}

          {/* Optional CTA button only when configured by Admin */}
          {currentAd.ctaText && (
            <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex justify-center pointer-events-auto">
              {isExternalCta ? (
                <a
                  href={currentAd.ctaLink || "/products"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#C4912A] to-[#EBC964] text-[#15130D] text-[10px] sm:text-xs font-extrabold uppercase tracking-wider shadow-lg hover:brightness-105 transition-all max-w-full truncate"
                >
                  <span className="truncate">{currentAd.ctaText}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </a>
              ) : (
                <Link
                  href={currentAd.ctaLink || "/products"}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#C4912A] to-[#EBC964] text-[#15130D] text-[10px] sm:text-xs font-extrabold uppercase tracking-wider shadow-lg hover:brightness-105 transition-all max-w-full truncate"
                >
                  <span className="truncate">{currentAd.ctaText}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </Link>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
