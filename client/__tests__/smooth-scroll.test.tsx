import React from "react";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Lenis from "lenis";
import SmoothScrollProvider from "@/components/ui/SmoothScrollProvider";

describe("SmoothScrollProvider", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    // Ensure browser APIs required by Lenis exist in jsdom
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }

    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }

    document.documentElement.removeAttribute("data-preloader-active");
    document.documentElement.removeAttribute("data-lenis-locked");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.documentElement.removeAttribute("data-preloader-active");
    document.documentElement.removeAttribute("data-lenis-locked");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  it("mounts Lenis onto documentElement and tears down cleanly", () => {
    act(() => {
      root.render(
        <SmoothScrollProvider>
          <div data-testid="child">Content</div>
        </SmoothScrollProvider>
      );
    });

    const instance = Lenis.get(document.documentElement);
    expect(instance).toBeDefined();
    expect(document.documentElement.classList.contains("lenis")).toBe(true);
    expect(instance?.options.allowNestedScroll).toBe("smooth");
    expect(instance?.options.stopInertiaOnNavigate).toBe(true);

    act(() => {
      root.unmount();
    });

    expect(Lenis.get(document.documentElement)).toBeUndefined();
    expect(document.documentElement.classList.contains("lenis")).toBe(false);
  });

  it("stops and restarts Lenis when modal or preloader locks scroll", async () => {
    act(() => {
      root.render(
        <SmoothScrollProvider>
          <div>Page</div>
        </SmoothScrollProvider>
      );
    });

    const instance = Lenis.get(document.documentElement)!;
    expect(instance.isStopped).toBe(false);

    // Preloader lock
    await act(async () => {
      document.documentElement.setAttribute("data-preloader-active", "true");
      await Promise.resolve();
    });
    expect(instance.isStopped).toBe(true);

    // Unlock preloader
    await act(async () => {
      document.documentElement.removeAttribute("data-preloader-active");
      await Promise.resolve();
    });
    expect(instance.isStopped).toBe(false);

    // Modal body overflow lock
    await act(async () => {
      document.body.style.overflow = "hidden";
      await Promise.resolve();
    });
    expect(instance.isStopped).toBe(true);

    // Clear modal lock
    await act(async () => {
      document.body.style.overflow = "unset";
      await Promise.resolve();
    });
    expect(instance.isStopped).toBe(false);
  });

  it("excludes interactive Leaflet maps from Lenis wheel hijacking", () => {
    act(() => {
      root.render(
        <SmoothScrollProvider>
          <div>Map test</div>
        </SmoothScrollProvider>
      );
    });

    const instance = Lenis.get(document.documentElement)!;
    const mapDiv = document.createElement("div");
    mapDiv.className = "leaflet-container";
    const normalDiv = document.createElement("div");

    expect(instance.options.prevent?.(mapDiv)).toBe(true);
    expect(instance.options.prevent?.(normalDiv)).toBe(false);
  });
});
