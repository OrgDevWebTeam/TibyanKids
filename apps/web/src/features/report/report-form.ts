import { type ApiResult, apiRequest } from "@/lib/api/client";

// A parent's report (Figma "Parent Dashboard", section 9): what it holds, what the form checks and
// how it is sent (POST /api/v1/reports, docs/contracts/content-reports.md).

export const PROBLEM_TYPES = ["technical", "content", "other"] as const;
export type ProblemType = (typeof PROBLEM_TYPES)[number];

export type ReportValues = {
  type: ProblemType | "";
  /** What the problem is, asked only for "other". */
  problem: string;
  subject: string;
  description: string;
};
export type ReportField = keyof ReportValues;

export const EMPTY_REPORT: ReportValues = { type: "", problem: "", subject: "", description: "" };

/** The longest text of each field. The same limits as the API's. */
export const REPORT_LIMITS = { problem: 100, subject: 120, description: 500 } as const;

/** The required fields left empty. */
export function missingFields(values: ReportValues): ReportField[] {
  const fields: ReportField[] = ["type", "problem", "subject", "description"];
  return fields.filter(
    (field) => (field !== "problem" || values.type === "other") && values[field].trim() === "",
  );
}

export type NewReport = {
  type: ProblemType;
  problem?: string;
  subject: string;
  description: string;
};

/** What is sent: trimmed, with the problem's own words only for "other". */
export function toNewReport(values: ReportValues & { type: ProblemType }): NewReport {
  return {
    type: values.type,
    ...(values.type === "other" ? { problem: values.problem.trim() } : {}),
    subject: values.subject.trim(),
    description: values.description.trim(),
  };
}

/** The saved report; `reference` is the number the parent is shown, such as "R-0219". */
export type SentReport = { id: string; reference?: string };

export async function sendReport(token: string, report: NewReport): Promise<ApiResult<SentReport>> {
  const result = await apiRequest<{ report: SentReport }>("/api/v1/reports", {
    method: "POST",
    token,
    body: report,
  });
  return result.ok ? { ok: true, data: result.data.report } : result;
}
