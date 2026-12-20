import ContentReport from "../Models/ContentReport.js";

// The reports a Platform Admin handles: about the app and not about content. Everything about
// content, also a parent's general report of the type "content", belongs to the Review Admin.
export const OPERATIONAL_TYPES = ["technical", "other"];
export const OPERATIONAL = { contentId: null, type: { $in: OPERATIONAL_TYPES } };

// "open" stays the stored status until a decision. An open report with an administrator is in
// progress, so the review team's routes and the dashboard keep their meaning of open.
export const REPORT_STATES = {
  new: { status: "open", assignedTo: null },
  in_progress: { status: "open", assignedTo: { $ne: null } },
  resolved: { status: "fixed" },
  dismissed: { status: "dismissed" },
};
export const stateOf = ({ status, assignedTo }) =>
  status === "open"
    ? assignedTo
      ? "in_progress"
      : "new"
    : status === "fixed"
      ? "resolved"
      : status;

export const countReports = (filter) => ContentReport.countDocuments({ ...OPERATIONAL, ...filter });

const DAY_MS = 24 * 60 * 60 * 1000;

/** The four numbers as they were at `at`. Resolved and the median look back `days` from there. */
async function numbersAt(at, days) {
  const open = {
    createdAt: { $lte: at },
    $or: [{ status: "open" }, { decidedAt: { $gt: at } }],
  };
  const [fresh, inProgress, resolved] = await Promise.all([
    countReports({ ...open, "assignments.0.at": { $not: { $lte: at } } }),
    countReports({ ...open, "assignments.0.at": { $lte: at } }),
    ContentReport.find({
      ...OPERATIONAL,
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
    new: fresh,
    inProgress,
    resolved: times.length,
    medianMs: times.length ? median : null,
  };
}

/** Now, and the same numbers a week ago. null before: there was no report yet to compare with. */
export async function reportMetrics(days, now = new Date()) {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const known = await ContentReport.exists({ ...OPERATIONAL, createdAt: { $lte: weekAgo } });
  const [current, before] = await Promise.all([
    numbersAt(now, days),
    known ? numbersAt(weekAgo, days) : null,
  ]);
  return { current, before };
}
