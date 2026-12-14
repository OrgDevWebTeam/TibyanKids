// The rules of the content review, in one place: the statuses, who reviews, and what always needs
// a review. No database here, so the model, the validation and the routes can all use it.

// The life of a piece of content. A reviewer approves or rejects what is in review. Rejected content
// is fixed and sent again. Approved content waits to be published.
export const CONTENT_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "rejected",
  "published",
  "archived",
];

// Who can review content, and so who can be chosen as its reviewer
export const REVIEWER_ROLES = ["reviewer", "platform_admin"];

// What a reviewer writes when they reject content: one note for each thing to fix
export const REVIEW_NOTES_MAX = 10;
export const REVIEW_NOTE_MAX_LENGTH = 500;

// Content in these domains always needs a reviewer's approval (the PM's decision, 2026-12-13)
const REVIEWED_DOMAINS = ["quran", "faith"];

// Quran tasks and Family Loop tasks always need a reviewer's approval before publishing
// (safety doc 2.3: tasks come from a reviewed table; ADR-0008), and so does everything about the
// Quran or faith, even when it is only one of its pillars. The author cannot switch it off.
export const alwaysNeedsReview = ({ type, domain, pillars }) =>
  type === "quran_task" ||
  type === "task" ||
  [domain, ...(pillars ?? [])].some((pillar) => REVIEWED_DOMAINS.includes(pillar));
