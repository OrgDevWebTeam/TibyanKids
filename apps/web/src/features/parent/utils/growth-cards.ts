import { type CSSProperties } from "react";
import { type GrowthDomain, type NextGoal } from "@/features/parent/api/growth-api";

// The domain cards of Child Growth (FE-10, Figma "Parent Dashboard", section 3), in the design's
// order. Quran has its own tab (Quran progress), so it is not one of them. Pure, so it is easy to
// test.

export const GROWTH_CARDS = ["character", "arabic", "future_skills", "faith"] as const;
export type GrowthCard = (typeof GROWTH_CARDS)[number];

/** The planets of the dashboard's "Status at a glance": the design's four, then Quran. */
export const PLANET_BARS = [...GROWTH_CARDS, "quran"] as const;
export type PlanetBar = (typeof PLANET_BARS)[number];

/**
 * color/domain/*: each domain's text and tint, as on the design's chips and icon tiles, and its
 * fill (color/domain/<name>/fill), for the history lines, the legend and the weekly bars. Each has
 * the design's light and dark value. Quran has its planet's violet.
 */
type Colours = { text: string; tint: string; fill: string };
export const GROWTH_COLOURS: Record<PlanetBar, { light: Colours; dark: Colours }> = {
  character: {
    light: { text: "#d46247", tint: "#ffe9e2", fill: "#f04828" },
    dark: { text: "#ffb49f", tint: "#5d2215", fill: "#ff7a59" },
  },
  arabic: {
    light: { text: "#e5a300", tint: "#fff4de", fill: "#e5a300" },
    dark: { text: "#ffdd99", tint: "#604607", fill: "#ffc53d" },
  },
  future_skills: {
    light: { text: "#11a56b", tint: "#e3faf0", fill: "#11a56b" },
    dark: { text: "#96eabe", tint: "#0a5238", fill: "#71e3ab" },
  },
  faith: {
    light: { text: "#853a6b", tint: "#ffe8f7", fill: "#e42374" },
    dark: { text: "#ffbbe8", tint: "#60224b", fill: "#ff8ad8" },
  },
  quran: {
    light: { text: "#6442e0", tint: "#ece7ff", fill: "#7c5cff" },
    dark: { text: "#c9bcff", tint: "#35257a", fill: "#9c8eff" },
  },
};

// A domain's colours follow the page's theme: domainColours() gives an element both sets, and
// DOMAIN picks the theme's set as --growth-fill, --growth-text and --growth-tint.
const DOMAIN_LIGHT =
  "[--growth-fill:var(--growth-fill-light)] [--growth-text:var(--growth-text-light)] [--growth-tint:var(--growth-tint-light)]";
const DOMAIN_DARK =
  "in-data-[theme=dark]:[--growth-fill:var(--growth-fill-dark)] in-data-[theme=dark]:[--growth-text:var(--growth-text-dark)] in-data-[theme=dark]:[--growth-tint:var(--growth-tint-dark)]";
export const DOMAIN = `${DOMAIN_LIGHT} ${DOMAIN_DARK}`;

export function domainColours(name: PlanetBar): CSSProperties {
  const { light, dark } = GROWTH_COLOURS[name];
  return {
    ["--growth-text-light" as string]: light.text,
    ["--growth-tint-light" as string]: light.tint,
    ["--growth-fill-light" as string]: light.fill,
    ["--growth-text-dark" as string]: dark.text,
    ["--growth-tint-dark" as string]: dark.tint,
    ["--growth-fill-dark" as string]: dark.fill,
  };
}

export type GrowthChip = "notAssessed" | "emerging" | "growing" | "strong";

/**
 * The chip of a domain card. The design names three stages; the API gives a level from 0 to 5, so
 * 0–1 is Emerging, 2–3 Growing and 4–5 Strong. No evidence yet is its own state, never a low level.
 */
export function growthChip(domain?: Pick<GrowthDomain, "status" | "level">): GrowthChip {
  if (!domain || domain.status === "not_assessed" || domain.level === null) return "notAssessed";
  if (domain.level <= 1) return "emerging";
  if (domain.level <= 3) return "growing";
  return "strong";
}

/** The dashboard home's "Next goals": the first two the Growth Map gives (the design shows two). */
export function nextGoals(domains: Pick<GrowthDomain, "nextGoal">[]): NextGoal[] {
  return domains.flatMap(({ nextGoal }) => (nextGoal ? [nextGoal] : [])).slice(0, 2);
}
