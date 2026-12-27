// The Platform Admin's Reports page (docs/contracts/admin-reports.md). It lists
// every report. Those about content are only read here: the Review Admin decides them, so the
// routes that change a report do not find them.
import Content from "../../content/models/Content.js";
import ContentReport from "../../content/models/ContentReport.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import AppError from "../../../shared/AppError.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { checkOwner, eligible } from "../../children/services/supportFlags.js";
import {
  isOperational,
  OPERATIONAL,
  REPORT_STATES,
  reportMetrics,
  stateOf,
} from "../services/operationalReports.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { reportsQuery } from "../validation/operationalReportValidation.js";
import { asActiveAdmin } from "../services/adminUsers.js";
import { notifySender } from "../../content/controllers/contentReportController.js";

// What the page calls each type, so that a search for the words on the screen finds them
const TYPE_WORDS = {
  technical: "technical problem technical issue مشكلة تقنية",
  other: "other أخرى",
  harassment: "harassment or abuse تحرش أو إساءة",
  parent_behaviour: "rude or disrespectful parent سلوك غير لائق من وليّ أمر",
  child_safety: "child safety concern قلق على سلامة طفل",
  session: "session or booking problem مشكلة في جلسة أو حجز",
  content: "content problem content issue مشكلة في المحتوى",
};

/** The titles of the pieces of content these reports are about, by id. */
async function titlesOf(reports) {
  const found = await Content.find({
    _id: { $in: reports.map((report) => report.contentId).filter(Boolean) },
  })
    .select("title")
    .lean();
  return new Map(found.map(({ _id, title }) => [String(_id), title]));
}

/** One report, as a row of the list. */
const row = (report, titles) => ({
  id: report._id,
  reference: report.reference ?? null,
  reporterRole: report.reporterRole ?? null,
  // null after the family deleted its account
  subject: report.subject ?? titles.get(String(report.contentId)) ?? null,
  type: report.type ?? "content",
  // false: about content, so the Review Admin decides it
  manageable: isOperational(report),
  problem: report.problem ?? null,
  status: stateOf(report),
  createdAt: report.createdAt,
});

/** The names of these accounts, by id. */
async function namesOf(ids) {
  const users = await User.find({ _id: { $in: ids.filter(Boolean) } })
    .select("name")
    .lean();
  const names = new Map(users.map((user) => [String(user._id), user.name ?? null]));
  return (id) => (id ? { id, name: names.get(String(id)) ?? null } : null);
}

/** The accounts that sent these reports, by id: a name, or null once deleted. */
async function reportersOf(reports) {
  // A child reports with the parent's account, so this is the parent, and nothing of the child
  const families = await Family.find({
    _id: { $in: reports.map((report) => report.familyId).filter(Boolean) },
  })
    .select("parentId")
    .lean();
  const parents = new Map(families.map((family) => [String(family._id), family.parentId]));
  const accountOf = (report) =>
    report.reporterId ?? report.senderId ?? parents.get(String(report.familyId));
  const person = await namesOf(reports.map(accountOf));
  return (report) => person(accountOf(report));
}

/** GET /admin/reports?days=&search=&role=&status=&page=&limit= */
export async function listOperationalReports(req, res) {
  const query = reportsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { days, search, role, status, page, limit } = query.data;
  const filter = { $and: [status ? REPORT_STATES[status] : {}] };
  // A child's report is shown as the parent's
  if (role) filter.reporterRole = role === "parent" ? { $in: ["parent", "child"] } : role;
  if (search) {
    const words = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    const types = Object.keys(TYPE_WORDS).filter((type) =>
      TYPE_WORDS[type].includes(search.toLowerCase()),
    );
    filter.$and.push({
      $or: [
        { subject: words },
        { problem: words },
        { reference: words },
        { type: { $in: types } },
        { contentId: { $in: await Content.distinct("_id", { title: words }) } },
        ...(types.includes("content") ? [{ contentId: { $type: "objectId" } }] : []),
      ],
    });
  }
  const [reports, total, metrics] = await Promise.all([
    ContentReport.find(filter)
      .select("+familyId +senderId")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ContentReport.countDocuments(filter),
    reportMetrics(days),
  ]);
  const [person, titles, reporter] = await Promise.all([
    namesOf(reports.map((report) => report.assignedTo)),
    titlesOf(reports),
    reportersOf(reports),
  ]);
  res.json({
    status: "success",
    days,
    metrics,
    items: reports.map((report) => ({
      ...row(report, titles),
      reporter: reporter(report),
      assignedTo: person(report.assignedTo),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}

/** The report's id from the address, or 404. */
function reportId(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError(404, "Report not found");
  return String(req.params.id);
}

/** GET /admin/reports/:id */
export async function operationalReport(req, res) {
  const report = await ContentReport.findOne({ _id: reportId(req) })
    .select("+assignments +familyId +senderId")
    .lean();
  if (!report) throw new AppError(404, "Report not found");
  const assignments = report.assignments ?? [];
  const owners = await User.find(eligible).sort({ name: 1, _id: 1 }).select("name").lean();
  const person = await namesOf([
    report.assignedTo,
    report.decidedBy,
    ...assignments.flatMap(({ by, to }) => [by, to]),
  ]);
  const closed = report.status !== "open";
  res.json({
    status: "success",
    report: {
      ...row(report, await titlesOf([report])),
      reporter: (await reportersOf([report]))(report),
      version: report.version ?? 0,
      description: report.description ?? (report.details || null),
      // Why, for a piece of content: one of REPORT_REASONS
      reason: report.reason ?? null,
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
  const version = Number(req.body.version);
  const filter = { ...OPERATIONAL, _id: { $eq: reportId(req) } };
  const report = await ContentReport.findOneAndUpdate(
    // Reports from before this page have no version
    { ...filter, status: "open", version: version ? { $eq: version } : { $in: [0, null] } },
    { ...update, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true, session },
  ).select("+familyId +senderId");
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
    return { report: closed, notified: await notifySender(closed, session) };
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
