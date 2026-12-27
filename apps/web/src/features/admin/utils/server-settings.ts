import { type ApiError, apiRequest } from "@/shared/api/client";

// The parts of Settings with routes of their own (docs/contracts/admin-settings.md): the account that sends
// the emails, the proof that sign-in codes arrive, and what a real site still needs.

export type MailSettings = {
  /** The address emails are sent from. */
  from: string | null;
  /** saved: entered here. server: set on the server. none: no email leaves the server. */
  source: "saved" | "server" | "none";
  hasKey: boolean;
};
export type MailDraft = { from: string; apiKey: string };
export type MailProblem = "email" | "key" | "missing";

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const KEY = /^re_[\w-]{8,200}$/;

/** What is missing or wrong in the email account. */
export function mailProblems(saved: MailSettings, draft: MailDraft) {
  const problems: Partial<Record<keyof MailDraft, MailProblem>> = {};
  const key = draft.apiKey.trim();
  if (!EMAIL.test(draft.from.trim())) problems.from = "email";
  if (key ? !KEY.test(key) : !saved.hasKey) problems.apiKey = key ? "key" : "missing";
  return problems;
}

export type TwoStepState = {
  email: string;
  /** A code reached this address. */
  confirmed: boolean;
  /** Admins with an address that belongs to nobody. */
  unreachable: number;
};
export type CodeProblem = "wrong" | "expired" | "limited" | "unsent" | "failed";
/** Why a code was not accepted. */
export function codeProblem({ code, kind }: ApiError): CodeProblem {
  if (code === "wrong_code") return "wrong";
  if (code === "code_expired") return "expired";
  if (code === "code_not_sent") return "unsent";
  return kind === "rate-limited" ? "limited" : "failed";
}

export type ReadinessCheck = {
  key: string;
  ok: boolean;
  where: "settings" | "server";
  /** The server's variable, for whoever runs it. */
  variable?: string;
};
export type Readiness = {
  environment: "development" | "staging" | "production";
  checks: ReadinessCheck[];
};

const admin = "/api/v1/admin";
/** Reads the email account. */
export const getMailSettings = (token: string) =>
  apiRequest<MailSettings>(admin + "/settings/email", { token });
/** Reads what is still missing before families can use the site. */
export const getReadiness = (token: string) =>
  apiRequest<Readiness>(admin + "/settings/readiness", { token });
/** Reads whether the second step is on. */
export const getTwoStep = (token: string) =>
  apiRequest<TwoStepState>(admin + "/two-step", { token });
/** Sends the admin a code. */
export const sendTwoStepCode = (token: string) =>
  apiRequest<{ sent: boolean }>(admin + "/two-step/code", { token, method: "POST" });
/** Checks the admin's code. */
export const confirmTwoStep = (token: string, code: string) =>
  apiRequest<{ confirmed: boolean }>(admin + "/two-step/confirm", {
    token,
    method: "POST",
    body: { code },
  });
