import { type ApiResult, apiRequest } from "@/shared/api/client";

// A report of a parent (Figma "Parent Dashboard", section 9) or a teacher: what it holds, what the form
// checks and how it is sent (POST /api/v1/reports, or /teacher/reports; docs/contracts/content-reports.md).

export const PROBLEM_TYPES = ["technical", "content", "other"] as const;
export type ProblemType = (typeof PROBLEM_TYPES)[number];

/** What a teacher can report. All of it goes to the Platform Admin. */
export const TEACHER_PROBLEM_TYPES = [
  "harassment",
  "parent_behaviour",
  "child_safety",
  "session",
  "technical",
  "other",
] as const;
export type TeacherProblemType = (typeof TEACHER_PROBLEM_TYPES)[number];

export type ReportValues<T extends string = ProblemType> = {
  type: T | "";
  /** What the problem is, asked only for "other". */
  problem: string;
  subject: string;
  description: string;
};
export type ReportField = keyof ReportValues;

export const EMPTY_REPORT: ReportValues<never> = {
  type: "",
  problem: "",
  subject: "",
  description: "",
};

/** The longest text of each field. The same limits as the API's. */
export const REPORT_LIMITS = { problem: 100, subject: 120, description: 500 } as const;
/** A teacher has more room, to describe an incident. */
export const TEACHER_DESCRIPTION_MAX = 2000;

/** The required fields left empty. */
export function missingFields(values: ReportValues<string>): ReportField[] {
  const fields: ReportField[] = ["type", "problem", "subject", "description"];
  return fields.filter(
    (field) => (field !== "problem" || values.type === "other") && values[field].trim() === "",
  );
}

export type NewReport<T extends string = ProblemType> = {
  type: T;
  problem?: string;
  subject: string;
  description: string;
};

/** What is sent: trimmed, with the problem's own words only for "other". */
export function toNewReport<T extends string>(values: ReportValues<T> & { type: T }): NewReport<T> {
  return {
    type: values.type,
    ...(values.type === "other" ? { problem: values.problem.trim() } : {}),
    subject: values.subject.trim(),
    description: values.description.trim(),
  };
}

/** The saved report; `reference` is the number the sender is shown, such as "R-0219". */
export type SentReport = { id: string; reference?: string };

/** Sends the report. */
async function send(path: string, token: string, report: NewReport<string>) {
  const result = await apiRequest<{ report: SentReport }>(path, {
    method: "POST",
    token,
    body: report,
  });
  return result.ok ? { ok: true as const, data: result.data.report } : result;
}

export type SendReport<T extends string> = (
  token: string,
  report: NewReport<T>,
) => Promise<ApiResult<SentReport>>;

/** Sends a parent's report. */
export const sendReport: SendReport<ProblemType> = (token, report) =>
  send("/api/v1/reports", token, report);

/** Sends a teacher's report. */
export const sendTeacherReport: SendReport<TeacherProblemType> = (token, report) =>
  send("/api/v1/teacher/reports", token, report);
