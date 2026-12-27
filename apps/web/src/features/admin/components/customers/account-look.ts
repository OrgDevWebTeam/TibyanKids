import type { Customer } from "./action-fields";
import { FOCUS_RING } from "@/shared/components/frame-look";

export type Page = {
  accounts: number;
  roleCounts?: Record<string, number>;
  needAttention: number;
  total: number;
  page: number;
  pages: number;
  users: Customer[];
};

export const empty = { flag: "", search: "", role: "", status: "", page: 1 };

export const dash = "—",
  dot = " · ";

export const tool =
  "rounded-control px-3 py-2 font-bold text-primary hover:bg-surface disabled:text-ink-muted disabled:opacity-60 " +
  FOCUS_RING;
