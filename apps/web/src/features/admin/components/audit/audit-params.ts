import { AUDIT_RANGES, type AuditRange, type AuditResult } from "@/features/admin/api/admin-api";
import {
  AUDIT_CATEGORIES,
  AUDIT_RISKS,
  type AuditAction,
  type AuditCategory,
  type AuditRisk,
  auditActions,
} from "@/features/admin/utils/audit-catalog";

export const tabs = ["all", "content_admin", "reviewer", "teacher", "payments"] as const;

type Tab = (typeof tabs)[number];
export const SIZES = [8, 20, 50, 100] as const;
export type Size = (typeof SIZES)[number];

export type Params = {
  range: AuditRange;
  tab: Tab;
  role?: string;
  kind?: string;
  state?: string;
  start?: string;
  end?: string;
  action?: AuditAction;
  category?: AuditCategory;
  risk?: AuditRisk;
  result?: AuditResult;
  page: number;
  size: Size;
};

export const RESULTS: AuditResult[] = ["success", "denied", "failure"];

/** The filters and the page from the address. */
export function readParams(search: string): Params {
  const query = new URLSearchParams(search);
  const get = (key: string) => query.get(key) ?? "";
  const range = AUDIT_RANGES.find((value) => value === get("range")) ?? "7";
  const action = auditActions().find((value) => value === get("type"));
  const category = AUDIT_CATEGORIES.find((value) => value === get("category"));
  const risk = AUDIT_RISKS.find((value) => value === get("risk"));
  const result = RESULTS.find((value) => value === get("result"));
  const page = Math.max(1, Math.floor(Number(get("page")) || 1));
  const size = SIZES.find((value) => String(value) === get("size")) ?? 8;
  const tab = tabs.find((v) => v === get("tab")) ?? "all";
  return {
    range,
    page,
    size,
    tab,
    role: get("role") || undefined,
    kind: get("kind") || undefined,
    state: get("state") || undefined,
    start: get("start") || undefined,
    end: get("end") || undefined,
    ...(action ? { action } : {}),
    ...(category ? { category } : {}),
    ...(risk ? { risk } : {}),
    ...(result ? { result } : {}),
  };
}
