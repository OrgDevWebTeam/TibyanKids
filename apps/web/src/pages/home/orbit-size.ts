import { useSyncExternalStore } from "react";
import { type Size } from "./planet-map";

// Which of the design's three sizes the screen is, and how big the 9–11 orbit's planets are on it.

const SIZE_QUERIES = {
  desktop: "(min-width: 1280px) and (min-height: 501px)",
  tablet: "(min-width: 768px) and (min-height: 501px)",
};

export function screenSize(): Size {
  if (matchMedia(SIZE_QUERIES.desktop).matches) return "desktop";
  return matchMedia(SIZE_QUERIES.tablet).matches ? "tablet" : "phone";
}

export function onScreenChange(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** The planets' size in each frame, against the desktop one (156px at the front of the orbit). */
const FRAME_SCALE: Record<Size, number> = { desktop: 1, tablet: 0.8333, phone: 0.6667 };

/**
 * The bottom bar keeps its height on a low screen, so there the planets shrink faster:
 * (height - from) / per. Measured on the narrowest screen of each size, where the bar is closest.
 */
const BAR: Record<Size, { from: number; per: number }> = {
  desktop: { from: 350, per: 295 },
  tablet: { from: 270, per: 355 },
  phone: { from: 210, per: 300 },
};

/**
 * The planets' scale: the frame's, or less where they would cover one another as they drift. The
 * orbit is as low as the screen, and two planets pass one above the other at each of its ends: they
 * are clear up to height / 650. An upright phone is narrow too: up to width / 700, no planet leaves
 * the screen. The Tablet and Desktop frames keep the design's size; the Phone's planets, which
 * would touch in its 390px, are a tenth smaller.
 */
export function orbitScale(size: Size, width: number, height: number): number {
  const bar = BAR[size];
  const scale = Math.min(
    FRAME_SCALE[size],
    height / 650,
    (height - bar.from) / bar.per,
    width / 700,
  );
  // A window too low for any planet still shows them
  return Math.max(0.3, Number(scale.toFixed(4)));
}

const orbitKey = () => {
  const size = screenSize();
  return `${size}:${orbitScale(size, window.innerWidth, window.innerHeight)}`;
};

/** The planets' scale on this screen, and the rocket's: 7/8 of it on phones, as in the frames. */
export function useOrbitScale() {
  const [size, scale] = useSyncExternalStore(onScreenChange, orbitKey).split(":");
  const planets = Number(scale);
  return { planets, rocket: size === "phone" ? planets * 0.875 : planets };
}
