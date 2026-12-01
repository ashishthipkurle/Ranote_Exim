"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const LenisInstanceContext = createContext<Lenis | null>(null);

export function useLenisInstance(): Lenis | null {
  return useContext(LenisInstanceContext);
}

function isPageScrollLocked(): boolean {
  if (typeof document === "undefined") return false;
  const html = document.documentElement;
  const body = document.body;
  return (
    html.getAttribute("data-preloader-active") === "true" ||
    html.getAttribute("data-lenis-locked") === "true" ||
    html.style.overflow === "hidden" ||
    html.style.overflow === "clip" ||
    body?.style.overflow === "hidden" ||
    body?.style.overflow === "clip"
  );
}

export default function SmoothScrollProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const lenisRef = useRef<Lenis | null>(null);
  const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const lenis = new Lenis({
      lerp: 0.085,
      wheelMultiplier: 1,
      touchMultiplier: 1.5,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
      allowNestedScroll: "smooth",
      stopInertiaOnNavigate: true,
      respectReducedMotion: true,
      prevent: (node) => {
        if (!(node instanceof HTMLElement)) return false;
        // Let Leaflet maps handle their own wheel/pinch zoom natively
        return node.classList.contains("leaflet-container");
      },
    });

    lenisRef.current = lenis;
    setLenisInstance(lenis);

    // Sync Lenis scroll updates directly into GSAP ScrollTrigger
    lenis.on("scroll", ScrollTrigger.update);

    // Drive Lenis from GSAP's unified requestAnimationFrame ticker
    const onTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    // Respect preloader, modal, and video-buffering scroll locks
    const syncLockState = () => {
      if (isPageScrollLocked()) {
        lenis.stop();
      } else if (lenis.isStopped) {
        lenis.start();
        lenis.resize();
      }
    };

    syncLockState();

    const observer = new MutationObserver(syncLockState);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-preloader-active", "data-lenis-locked"],
    });
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ["style"],
      });
    }

    return () => {
      observer.disconnect();
      gsap.ticker.remove(onTick);
      lenis.off("scroll", ScrollTrigger.update);
      lenis.destroy();
      lenisRef.current = null;
      setLenisInstance(null);
    };
  }, []);

  // Recalculate dimensions & ScrollTrigger positions after route changes
  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;

    const rafId = requestAnimationFrame(() => {
      lenis.resize();
      const mainScroller = document.querySelector("main.main");
      if (mainScroller) {
        Lenis.get(mainScroller)?.resize();
      }
      ScrollTrigger.refresh();
    });

    return () => cancelAnimationFrame(rafId);
  }, [pathname]);

  return (
    <LenisInstanceContext.Provider value={lenisInstance}>
      {children}
    </LenisInstanceContext.Provider>
  );
}
