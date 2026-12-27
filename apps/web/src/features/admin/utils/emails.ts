import { apiRequest } from "@/shared/api/client";
import { usersPath } from "@/features/admin/components/customer-actions";
import { type Customer } from "@/features/admin/components/customers/action-fields";
import { type PlanText } from "./subscriptions";

// The Emails page (docs/contracts/admin-emails.md). What is allowed always comes from the API.

/** news: only to people who turned it on. offer: a coupon. message: about someone's account. */
export type EmailKind = "news" | "offer" | "message";
export type Audience = "all" | "plans" | "people";

export type SentNews = {
  id: string;
  kind: EmailKind;
  audience: Audience;
  /** The code of the coupon in it. */
  coupon: string | null;
  subject: string;
  status: "sending" | "sent" | "stopped";
  /** How many it was for when it was sent. */
  total: number;
  sent: number;
  failed: number;
  createdAt: string;
};
/** An automatic email: how many of it went out in the days that are counted. */
export type AutomaticKind =
  | "verification"
  | "password_reset"
  | "staff_invite"
  | "admin_code"
  | "account_recovered"
  | "email_change"
  | "account_status"
  | "lesson_booked"
  | "lesson_notice"
  | "lesson_starting"
  | "receipt"
  | "refund"
  | "payment_failed"
  | "plan_notice";
export type Automatic = {
  /** The first day that is counted, 30 days ago at most. null: nothing is counted yet. */
  since: string | null;
  kinds: { kind: AutomaticKind; sent: number; failed: number; lastSentAt: string | null }[];
};

/** How the sending of one email ended. Finished is not the same as sent: it can have reached nobody. */
export function outcomeOf({ status, total, sent }: SentNews) {
  if (status !== "sent" || sent > 0) return status;
  return total === 0 ? "nobody" : "failed";
}
/** The ones it was for who turned such emails off, or whose account closed, before it was their turn. */
export const leftOut = ({ status, total, sent, failed }: SentNews) =>
  status === "sent" ? Math.max(0, total - sent - failed) : 0;

export type Emails = {
  /** false: no email provider is set up, so nothing really goes out. */
  real: boolean;
  /** false: the links in the emails only work on the developer's computer. */
  publicLinks: boolean;
  automatic: Automatic;
  /** How many people have product news on now. */
  readers: number;
  limits: Record<"subject" | "body" | "label" | "url" | "people", number>;
  /** What a family can have now, "free" too. */
  plans: { key: string; name: PlanText }[];
  /** The ones that work now. */
  coupons: { code: string; percent: number }[];
  news: SentNews[];
};
/** Reads the emails' settings and the news. */
export const getEmails = (token: string) => apiRequest<Emails>("/api/v1/admin/emails", { token });

/** Someone an email can be sent to. */
export type Person = {
  id: string;
  name: string | null;
  email: string;
  role: string;
  /** null: not a parent. */
  plan: PlanText | null;
  productNews: boolean;
  /** false: not a parent, or they stopped offers. */
  offers: boolean;
};
/** Finds people by name or email. */
export const findPeople = (token: string, search: string) =>
  apiRequest<{ people: Person[] }>(
    `/api/v1/admin/emails/people?search=${encodeURIComponent(search)}`,
    { token },
  );

/** The form. `hasLink`: the email has a button. */
export type NewsDraft = {
  kind: EmailKind;
  to: Audience;
  plans: string[];
  people: Person[];
  /** A code, or empty. */
  coupon: string;
  subject: string;
  body: string;
  hasLink: boolean;
  label: string;
  url: string;
};
/** News with nothing written yet. */
export const emptyNews = (): NewsDraft => ({
  kind: "news",
  to: "all",
  plans: [],
  people: [],
  coupon: "",
  subject: "",
  body: "",
  hasLink: false,
  label: "",
  url: "",
});

export type Problem = "needed" | "tooLong" | "badUrl" | "nobody";

/** Whether the text is a secure address. */
function isHttps(text: string): boolean {
  try {
    return new URL(text).protocol === "https:";
  } catch {
    return false;
  }
}

/** Who it is for, as the API takes it. Only an offer has a coupon, and a message is for chosen people. */
export function targetOf({ kind, to, plans, people, coupon }: NewsDraft) {
  const type = kind === "message" ? "people" : to;
  return {
    kind,
    audience:
      type === "all"
        ? { type }
        : type === "plans"
          ? { type, plans }
          : { type, ids: people.map(({ id }) => id) },
    coupon: kind === "offer" && coupon ? coupon : null,
  };
}
/** Whether nobody was chosen. */
const isEmpty = ({ audience }: ReturnType<typeof targetOf>) =>
  audience.plans?.length === 0 || audience.ids?.length === 0;

/** How many would get it now. */
export const countNews = (token: string, target: ReturnType<typeof targetOf>) =>
  apiRequest<{ total: number }>("/api/v1/admin/emails/news/count", {
    token,
    method: "POST",
    body: target,
  });

/** What to send, and what is wrong by field. */
export function readNews(draft: NewsDraft, limits: Emails["limits"]) {
  const wrong: Record<string, Problem> = {};
  const read = (field: "subject" | "body" | "label") => {
    const text = draft[field].trim();
    if (!text) wrong[field] = "needed";
    else if (text.length > limits[field]) wrong[field] = "tooLong";
    return text;
  };
  const target = targetOf(draft);
  if (isEmpty(target)) wrong.audience = "nobody";
  if (target.kind === "offer" && !target.coupon) wrong.coupon = "needed";
  const values = {
    ...target,
    subject: read("subject"),
    body: read("body"),
    link: draft.hasLink ? { label: read("label"), url: draft.url.trim() } : null,
  };
  if (values.link) {
    if (!isHttps(values.link.url)) wrong.url = "badUrl";
    else if (values.link.url.length > limits.url) wrong.url = "tooLong";
  }
  return { values, wrong };
}

/** Sends the same email only to the admin who writes it. */
export const sendTest = (token: string, values: ReturnType<typeof readNews>["values"]) =>
  apiRequest("/api/v1/admin/emails/news/test", { token, method: "POST", body: values });

export type ClosedState = "suspended" | "deactivated";
/** Reads the closed accounts, page by page. */
export const getClosed = (token: string, status: ClosedState, page: number) =>
  apiRequest<{ users: Customer[]; pages: number }>(`${usersPath}?status=${status}&page=${page}`, {
    token,
  });
/** Sends the email about the account's state again. */
export const sendStatusEmail = (token: string, id: string) =>
  apiRequest(`${usersPath}/${id}/status-email`, { token, method: "POST" });
