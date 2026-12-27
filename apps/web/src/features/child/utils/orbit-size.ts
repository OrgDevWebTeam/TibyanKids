import { useSyncExternalStore } from "react";
import { type Size } from "./planet-map";

// Which of the design's three sizes the screen is, and how big the 9–11 orbit's planets are on it.

const SIZE_QUERIES = {
  desktop: "(min-width: 1280px) and (min-height: 501px)",
  tablet: "(min-width: 768px) and (min-height: 501px)",
};

/** Phone, tablet or desktop. */
export function screenSize(): Size {
  if (matchMedia(SIZE_QUERIES.desktop).matches) return "desktop";
  return matchMedia(SIZE_QUERIES.tablet).matches ? "tablet" : "phone";
}

/** Listens for a change of the screen's size. */
export function onScreenChange(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The planets' largest scale (at 1 a planet is 156px at the front of the orbit). Desktop and Tablet
 * are 1.4 times the design's frames, as asked in the review; on a phone the frame's size is already
 * the largest its low screen holds.
 */
const LARGEST: Record<Size, number> = { desktop: 1.4, tablet: 1.2, phone: 0.6667 };

/** Two planets pass one above the other at each end of the orbit, clear up to height / this. */
const PASS: Record<Size, number> = { desktop: 605, tablet: 620, phone: 650 };

/** On an upright screen: up to width / this, no planet leaves the screen or touches its neighbour. */
const NARROW = 700;

/**
 * The bottom bar keeps its height on a low screen, so there the planets shrink faster:
 * (height - from) / per. Measured on the narrowest screen of each size, where the bar is closest.
 */
const BAR: Record<Size, { from: number; per: number }> = {
  desktop: { from: 382, per: 250 },
  tablet: { from: 380, per: 280 },
  phone: { from: 210, per: 300 },
};

/** The planets' scale: the largest, or less where they would cover one another as they drift. */
export function orbitScale(size: Size, width: number, height: number): number {
  const bar = BAR[size];
  const scale = Math.min(
    LARGEST[size],
    height / PASS[size],
    (height - bar.from) / bar.per,
    width / NARROW,
  );
  // A window too low for any planet still shows them
  return Math.max(0.3, Number(scale.toFixed(4)));
}

/** Changes whenever the orbits' size does. */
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
