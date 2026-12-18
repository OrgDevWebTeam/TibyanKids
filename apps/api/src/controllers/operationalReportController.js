// The Platform Admin's Reports page (docs/contracts/admin-reports.md). The same reports that
// parents send with POST /reports. Reports about content stay with the Review Admin and are not
// found here, not even by id.
import ContentReport from "../Models/ContentReport.js";
import Family from "../Models/Family.js";
import User from "../Models/User.js";
import AppError from "../utils/AppError.js";
import { invalidInput } from "../middlewares/validate.js";
import { checkOwner, eligible } from "../services/supportFlags.js";
import {
  OPERATIONAL,
  REPORT_STATES,
  reportMetrics,
  stateOf,
} from "../services/operationalReports.js";
import { recordAudit } from "../utils/audit.js";
import { reportsQuery } from "../validations/operationalReportValidation.js";
import { asActiveAdmin } from "./adminUserController.js";
import { notifyParent } from "./contentReportController.js";

// What the page calls each type, so that a search for the words on the screen finds them
const TYPE_WORDS = {
  technical: "technical problem technical issue مشكلة تقنية",
  other: "other أخرى",
};

const row = (report) => ({
  id: report._id,
  reference: report.reference ?? null,
  reporterRole: report.reporterRole ?? null,
  // null after the family deleted its account
  subject: report.subject ?? null,
  type: report.type,
  problem: report.problem ?? null,
  status: stateOf(report),
  createdAt: report.createdAt,
});

async function namesOf(ids) {
  const users = await User.find({ _id: { $in: ids.filter(Boolean) } })
    .select("name")
    .lean();
  const names = new Map(users.map((user) => [String(user._id), user.name ?? null]));
  return (id) => (id ? { id, name: names.get(String(id)) ?? null } : null);
}

/** GET /admin/reports?days=&search=&role=&status=&page=&limit= */
export async function listOperationalReports(req, res) {
  const query = reportsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { days, search, role, status, page, limit } = query.data;
  const filter = { ...OPERATIONAL, ...(status ? REPORT_STATES[status] : { status: "open" }) };
  if (role) filter.reporterRole = role;
  if (search) {
    const words = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    const types = Object.keys(TYPE_WORDS).filter((type) =>
      TYPE_WORDS[type].includes(search.toLowerCase()),
    );
    filter.$or = [
      { subject: words },
      { problem: words },
      { reference: words },
      { type: { $in: types } },
    ];
  }
  const [reports, total, metrics] = await Promise.all([
    ContentReport.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ContentReport.countDocuments(filter),
    reportMetrics(days),
  ]);
  const person = await namesOf(reports.map((report) => report.assignedTo));
  res.json({
    status: "success",
    days,
    metrics,
    items: reports.map((report) => ({ ...row(report), assignedTo: person(report.assignedTo) })),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}

function reportId(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Report not found");
  return String(req.params.id);
}

/** GET /admin/reports/:id. Names the person who reported, so that they can be helped. */
export async function operationalReport(req, res) {
  const report = await ContentReport.findOne({ ...OPERATIONAL, _id: reportId(req) })
    .select("+familyId +assignments")
    .lean();
  if (!report) throw new AppError(404, "Report not found");
  const assignments = report.assignments ?? [];
  const [family, owners] = await Promise.all([
    report.familyId ? Family.findById(report.familyId).select("parentId").lean() : null,
    User.find(eligible).sort({ name: 1, _id: 1 }).select("name").lean(),
  ]);
  const person = await namesOf([
    family?.parentId,
    report.assignedTo,
    report.decidedBy,
    ...assignments.flatMap(({ by, to }) => [by, to]),
  ]);
  const closed = report.status !== "open";
  res.json({
    status: "success",
    report: {
      ...row(report),
      version: report.version ?? 0,
      description: report.description ?? null,
      reporterName: person(family?.parentId)?.name ?? null,
      assignedTo: person(report.assignedTo),
      note: report.decisionNote || null,
      activity: [
        { kind: "received", at: report.createdAt },
        ...assignments.map(({ at, by, to }) => ({
          kind: "assigned",
          at,
          by: person(by)?.name ?? null,
          to: person(to)?.name ?? null,
        })),
        ...(closed
          ? [
              {
                kind: stateOf(report),
                at: report.decidedAt,
                by: person(report.decidedBy)?.name ?? null,
              },
            ]
          : []),
      ],
    },
    owners: owners.map((owner) => ({ id: owner._id, name: owner.name ?? null })),
  });
}

/** Changes an open report that nobody changed since the administrator opened it. */
async function change(req, update, session) {
  const { version } = req.body;
  const filter = { ...OPERATIONAL, _id: reportId(req) };
  const report = await ContentReport.findOneAndUpdate(
    // Reports from before this page have no version
    { ...filter, status: "open", version: version || { $in: [0, null] } },
    { ...update, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true, session },
  ).select("+familyId");
  if (report) return report;
  if (await ContentReport.exists(filter).session(session))
    throw new AppError(409, "Refresh this report", "stale");
  throw new AppError(404, "Report not found");
}

/** POST /admin/reports/:id/assign. The first assignment moves a new report to in progress. */
export async function assignOperationalReport(req, res) {
  const { owner } = req.body;
  const report = await asActiveAdmin(req, async (session) => {
    await checkOwner(owner, session);
    const changed = await change(
      req,
      {
        $set: { assignedTo: owner },
        $push: { assignments: { by: req.user._id, to: owner, at: new Date() } },
      },
      session,
    );
    await recordAudit({
      actor: req.user,
      action: "report.assigned",
      target: { type: "ContentReport", id: changed._id },
      session,
    });
    return changed;
  });
  res.json({
    status: "success",
    report: { id: report._id, status: stateOf(report), version: report.version },
  });
}

/** POST /admin/reports/:id/resolve and /dismiss. The note never leaves the team. */
export const closeOperationalReport = (status) => async (req, res) => {
  const { report, notified } = await asActiveAdmin(req, async (session) => {
    const closed = await change(
      req,
      {
        $set: {
          status,
          decisionNote: req.body.note ?? "",
          decidedBy: req.user._id,
          decidedAt: new Date(),
        },
      },
      session,
    );
    await recordAudit({
      actor: req.user,
      action: "report.decided",
      target: { type: "ContentReport", id: closed._id },
      meta: { reason: status },
      session,
    });
    return { report: closed, notified: await notifyParent(closed, session) };
  });
  res.json({
    status: "success",
    report: {
      id: report._id,
      reference: report.reference ?? null,
      status: stateOf(report),
      version: report.version,
    },
    notified,
  });
};
