import ContentReport, { TEACHER_REPORT_TYPES } from "../../content/models/ContentReport.js";

// The Platform Admin sees every report and handles those about the app. Everything about content,
// also a parent's general report of the type "content", is the Review Admin's to decide.
// "technical", "other" and what only a teacher reports, such as harassment.
const OPERATIONAL_TYPES = TEACHER_REPORT_TYPES;
export const OPERATIONAL = { contentId: null, type: { $in: OPERATIONAL_TYPES } };

// "open" stays the stored status until a decision. An open report with an administrator, or one
// about content sent on to a Content Admin, is in progress, so the review team's routes and the
// dashboard keep their meaning of open. null also finds a missing field.
export const REPORT_STATES = {
  active: { status: "open" },
  new: { status: "open", assignedTo: null, forwardedAt: null },
  in_progress: {
    status: "open",
    $or: [{ assignedTo: { $ne: null } }, { forwardedAt: { $ne: null } }],
  },
  resolved: { status: "fixed" },
  dismissed: { status: "dismissed" },
};
/** Whether a report is new, in progress or resolved. */
export const stateOf = ({ status, assignedTo, forwardedAt }) =>
  status === "open"
    ? assignedTo || forwardedAt
      ? "in_progress"
      : "new"
    : status === "fixed"
      ? "resolved"
      : status;

/** Whether the report is for the admins, not about content. */
export const isOperational = ({ contentId, type }) =>
  !contentId && OPERATIONAL_TYPES.includes(type);

const DAY_MS = 24 * 60 * 60 * 1000;

/** The numbers of all reports as they were at `at`. Resolved and the median look back `days` from there. */
async function numbersAt(at, days) {
  const open = {
    createdAt: { $lte: at },
    $or: [{ status: "open" }, { decidedAt: { $gt: at } }],
  };
  const started = { $or: [{ "assignments.0.at": { $lte: at } }, { forwardedAt: { $lte: at } }] };
  const [total, active, inProgress, resolved] = await Promise.all([
    ContentReport.countDocuments({ createdAt: { $lte: at } }),
    ContentReport.countDocuments(open),
    ContentReport.countDocuments({ $and: [open, started] }),
    ContentReport.find({
      status: "fixed",
      decidedAt: { $gt: new Date(at.getTime() - days * DAY_MS), $lte: at },
    })
      .select("createdAt decidedAt")
      .lean(),
  ]);
  const times = resolved.map((r) => r.decidedAt - r.createdAt).sort((a, b) => a - b);
  const middle = times.length >> 1;
  const median = times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
  return {
    total,
    new: active - inProgress,
    inProgress,
    resolved: times.length,
    medianMs: times.length ? median : null,
  };
}

/** Now, and the same numbers a week ago. null before: there was no report yet to compare with. */
export async function reportMetrics(days, now = new Date()) {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const known = await ContentReport.exists({ createdAt: { $lte: weekAgo } });
  const [current, before] = await Promise.all([
    numbersAt(now, days),
    known ? numbersAt(weekAgo, days) : null,
  ]);
  return { current, before };
}
