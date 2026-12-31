import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateVideoMetadata } from "@/lib/upload-validation";
import { sanitizeSafeUrl } from "@/lib/ad-videos-server";
import AdVideoSpotlight from "@/components/homepage/AdVideoSpotlight";
import type { HomeAdVideoDTO } from "@/lib/types";

const SAMPLE_ADS: HomeAdVideoDTO[] = [
  {
    id: "ad-1",
    title: "Spices Harvest 2026",
    subtitle: "Direct farm sourcing across India",
    videoUrl: "https://res.cloudinary.com/demo/video/upload/spices.mp4",
    publicId: "ranote-exim/ads/spices",
    ctaText: "Explore Spices",
    ctaLink: "/products?category=FOOD",
    orderIndex: 0,
    isActive: true,
    duration: 15,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "ad-2",
    title: "Industrial Logistics Hub",
    subtitle: "Containerized sea and air freight",
    videoUrl: "https://res.cloudinary.com/demo/video/upload/logistics.mp4",
    publicId: "ranote-exim/ads/logistics",
    ctaText: null,
    ctaLink: null,
    orderIndex: 1,
    isActive: true,
    duration: 22,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

describe("Ad Video Validation & Security", () => {
  it("validates allowed video formats and enforces 100MB limit", () => {
    expect(
      validateVideoMetadata({
        fileName: "promo.mp4",
        fileType: "video/mp4",
        fileSize: 12 * 1024 * 1024,
      }).isValid
    ).toBe(true);

    expect(
      validateVideoMetadata({
        fileName: "clip.webm",
        fileType: "video/webm",
        fileSize: 5 * 1024 * 1024,
      }).isValid
    ).toBe(true);

    expect(
      validateVideoMetadata({
        fileName: "malware.exe",
        fileType: "video/mp4",
        fileSize: 1024,
      }).isValid
    ).toBe(false);

    expect(
      validateVideoMetadata({
        fileName: "huge.mp4",
        fileType: "video/mp4",
        fileSize: 101 * 1024 * 1024,
      }).isValid
    ).toBe(false);
  });

  it("sanitizes video and CTA URLs against unsafe schemes", () => {
    expect(sanitizeSafeUrl("https://res.cloudinary.com/dpy7s0cbs/video/upload/v1/ad.mp4")).toBe(
      "https://res.cloudinary.com/dpy7s0cbs/video/upload/v1/ad.mp4"
    );
    expect(sanitizeSafeUrl("/products?category=TEXTILES")).toBe("/products?category=TEXTILES");
    expect(sanitizeSafeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeSafeUrl("//evil.example/payload")).toBeNull();
    expect(sanitizeSafeUrl("   ")).toBeNull();
  });
});

describe("AdVideoSpotlight Floating Screen", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    HTMLMediaElement.prototype.pause = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it("renders nothing when there are no active ad videos", () => {
    act(() => {
      root.render(<AdVideoSpotlight initialVideos={[]} />);
    });

    expect(container.querySelector("#landing-ads")).toBeNull();
  });

  it("renders as a fixed bottom-left floating screen with only the top-right hide button", () => {
    act(() => {
      root.render(<AdVideoSpotlight initialVideos={[SAMPLE_ADS[0]]} />);
    });

    const asideEl = container.querySelector("#landing-ads");
    const videoEl = container.querySelector("video") as HTMLVideoElement | null;
    const buttons = container.querySelectorAll("button");

    expect(asideEl?.className).toContain("fixed");
    expect(asideEl?.className).toContain("bottom-4");
    expect(asideEl?.className).toContain("left-4");
    expect(asideEl?.getAttribute("aria-hidden")).toBe("false");
    expect(videoEl).not.toBeNull();
    expect(videoEl?.loop).toBe(true);
    expect(videoEl?.controls).toBe(false);
    expect(videoEl?.muted).toBe(true);
    expect(videoEl?.src).toContain("spices.mp4");

    // Only the top-right hide button should be present (no play/pause/mute/seek controls)
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute("aria-label")).toBe("Hide floating ad video");
    expect(container.querySelector('[role="slider"]')).toBeNull();
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/products?category=FOOD");
  });

  it("hides into the left edge revealing a 2-arrow expand node, and re-opens on home revisits", () => {
    act(() => {
      root.render(<AdVideoSpotlight initialVideos={[SAMPLE_ADS[0]]} />);
    });

    const hideBtn = container.querySelector(
      'button[aria-label="Hide floating ad video"]'
    ) as HTMLButtonElement;
    expect(hideBtn).not.toBeNull();

    // Click hide -> slides off left edge, pauses video, and reveals left-edge 2-arrow node
    act(() => {
      hideBtn.click();
    });

    const asideHidden = container.querySelector("#landing-ads");
    expect(asideHidden?.getAttribute("aria-hidden")).toBe("true");
    expect(asideHidden?.className).toContain("-translate-x-");

    const expandNode = container.querySelector(
      'button[aria-label="Show floating ad video"]'
    ) as HTMLButtonElement;
    expect(expandNode).not.toBeNull();
    expect(expandNode.className).toContain("left-0");

    // Click left-edge 2-arrow node -> opens floating screen again
    act(() => {
      expandNode.click();
    });
    expect(container.querySelector("#landing-ads")?.getAttribute("aria-hidden")).toBe("false");
    expect(container.querySelector('button[aria-label="Show floating ad video"]')).toBeNull();

    // Simulate hiding, navigating away (unmount), and returning to home (remount) -> opens automatically
    act(() => {
      (container.querySelector('button[aria-label="Hide floating ad video"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector("#landing-ads")?.getAttribute("aria-hidden")).toBe("true");

    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    act(() => {
      root.render(<AdVideoSpotlight initialVideos={[SAMPLE_ADS[0]]} />);
    });
    expect(container.querySelector("#landing-ads")?.getAttribute("aria-hidden")).toBe("false");
    expect(container.querySelector('button[aria-label="Show floating ad video"]')).toBeNull();
  });

  it("plays multiple ad videos sequentially in an endless loop and omits CTA when unset", () => {
    act(() => {
      root.render(<AdVideoSpotlight initialVideos={SAMPLE_ADS} />);
    });

    const getMainVideo = () => container.querySelector("video:not(.hidden)") as HTMLVideoElement;
    expect(getMainVideo().src).toContain("spices.mp4");
    expect(getMainVideo().loop).toBe(false);
    expect(container.querySelector("a")?.textContent).toContain("Explore Spices");

    // Finish ad 1 -> advances to ad 2 (which has no CTA)
    act(() => {
      getMainVideo().dispatchEvent(new Event("ended"));
    });
    expect(getMainVideo().src).toContain("logistics.mp4");
    expect(container.querySelector("a")).toBeNull();

    // Finish ad 2 -> loops cleanly back to ad 1
    act(() => {
      getMainVideo().dispatchEvent(new Event("ended"));
    });
    expect(getMainVideo().src).toContain("spices.mp4");
  });
});
