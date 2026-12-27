import type { Domain } from "./controls";

export const keys = ["independent", "reminder", "not_observed"] as const;
export type Key = (typeof keys)[number];

export type Outcomes = Record<Key, { count: number; percent: number | null }>;
export type Task = {
  id: string;
  code: string | null;
  title: string;
  /** None for a family task. */
  domain?: Domain | null;
  level: string | null;
  codes: string[];
  total: number;
  outcomes: Outcomes;
};
export type Data = { items: Task[]; timeZone: string };
export type Answer = {
  id: string;
  status: Key;
  note: string | null;
  additionalNote: string | null;
  at: string;
  parent: { id: string; name: string | null } | null;
};

export const SORTS = {
  not_observed: "not_observed",
  independent: "independent",
  reminder: "reminder",
  total: "total",
};
export type Filters = {
  q: string;
  level: string;
  from: string;
  to: string;
  sort: keyof typeof SORTS;
};

/** The answer most parents chose, or null with no answers. */
export const topOf = (outcomes: Outcomes, total: number): Key | null =>
  total
    ? keys.reduce((best, key) => (outcomes[key].count > outcomes[best].count ? key : best))
    : null;
