import mongoose from "mongoose";
import PlacementBank from "../models/PlacementBank.js";
import PlacementItem from "../models/PlacementItem.js";
import { PLACEMENT } from "../../content/models/PlanetOrder.js";
import User from "../../accounts/models/User.js";
import { itemIssues } from "./placementFile.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { arrange, orderOf } from "../../content/services/planetOrder.js";

export const TARGET = "PlacementItem";
export const DONE = ["published", "archived"];
export const EDITABLE = ["draft", "rejected"];

/** Writes an item's change in the audit log. */
export const audit = ({ actor, action, id, session, meta, result }) =>
  recordAudit({ actor, action, target: { type: TARGET, id }, session, meta, result });

// --- Reading -----------------------------------------------------------------------------------------

/** Who it was, or null when nobody is known. */
const person = (names, id) =>
  id && names.has(String(id)) ? { id, name: names.get(String(id)) } : null;

/** The names of everyone a list of versions mentions: never their email. */
async function namesOf(versions) {
  const ids = versions.flatMap((version) =>
    [
      version.createdBy,
      version.updatedBy,
      version.reviewedBy,
      version.publishedBy,
      version.rejection?.by,
    ].filter(Boolean),
  );
  const users = await User.find({ _id: { $in: ids } })
    .select("name")
    .lean();
  return new Map(users.map(({ _id, name }) => [String(_id), name]));
}

/** One version as the content team sees it. Built field by field. */
function itemView(version, names) {
  return {
    id: version._id,
    code: version.code,
    type: version.type,
    version: version.version,
    status: version.status,
    track: version.track ?? null,
    kind: version.kind ?? null,
    step: version.step ?? null,
    difficulty: version.difficulty ?? null,
    ageBands: version.ageBands ?? [],
    ayat: (version.ayat ?? []).map(({ surah, ayah }) => ({ surah, ayah })),
    body: version.body,
    rootId: version.rootId,
    previousVersion: version.previousVersion ?? null,
    // An approval in the app, by a reviewer's account
    approval: version.reviewedBy
      ? {
          by: person(names, version.reviewedBy),
          at: version.approvedAt ?? null,
          note: version.approvalNote ?? null,
        }
      : null,
    // An approval given outside the app, by someone with no account
    signOff: version.signOff
      ? {
          by: version.signOff.by,
          method: version.signOff.method,
          recordedBy: version.signOff.recordedBy,
          date: version.signOff.date,
        }
      : null,
    rejection: version.rejection
      ? {
          notes: version.rejection.notes,
          by: person(names, version.rejection.by),
          at: version.rejection.at,
        }
      : null,
    createdBy: person(names, version.createdBy),
    updatedBy: person(names, version.updatedBy),
    publishedBy: person(names, version.publishedBy),
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
    submittedAt: version.submittedAt ?? null,
    publishedAt: version.publishedAt ?? null,
    archivedAt: version.archivedAt ?? null,
  };
}

/** The version as a plain object. */
export const plain = (version) => (version.toObject ? version.toObject() : version);

/** Items as the team sees them, with the names. */
export async function viewsOf(versions) {
  const list = versions.map(plain);
  const names = await namesOf(list);
  return list.map((version) => itemView(version, names));
}

/** One item as the team sees it. */
export const viewOne = async (version) => (await viewsOf([version]))[0];

/** The version in the URL, or a 404. */
export async function findVersion(id, session = null) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "Placement item not found");
  const found = await PlacementItem.findById(String(id)).session(session);
  if (!found) throw new AppError(404, "Placement item not found");
  return found;
}

// --- What stops it -----------------------------------------------------------------------------------

/** What is wrong with an item. */
export const itemProblems = ({ type, code, body }) =>
  itemIssues(type, code, body).map(({ path, message }) => ({
    code: "item_invalid",
    field: ["body", ...path].join("."),
    message,
  }));

export const APPROVAL_MISSING = {
  code: "approval_missing",
  field: null,
  message: "A reviewer must approve it first",
};

/** The release's versions with this one in place of the published version of its code. */
export function withVersion(versions, version) {
  const next = [...versions];
  const at = next.findIndex(({ code }) => code === version.code);
  if (at < 0) next.push(plain(version));
  else next[at] = plain(version);
  return next;
}

/** The versions without this one. */
export const withoutVersion = (versions, version) =>
  versions.filter(({ _id }) => !_id.equals(version._id));

/** The answer when something is still missing. */
export const notReady = (res, message, problems) =>
  res.status(409).json({ status: "fail", message, problems });

/** A unique index refused it: someone did the same at the same moment. */
export async function sameMoment(work) {
  try {
    return await work();
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "Someone changed the placement bank at the same moment: try again");
    }
    throw error;
  }
}

/** These versions in the content admin's order (PUT /placement-items/order). */
const inOrder = async (versions) => arrange(versions, await orderOf(PLACEMENT), ({ code }) => code);

/** The next release of the bank, made of these versions, in the content admin's order. */
export const nextRelease = async (release, versions, reason, actor, session) =>
  PlacementBank.create(
    [
      {
        number: release.number + 1,
        items: (await inOrder(versions)).map(({ _id }) => _id),
        reason,
        createdBy: actor._id,
      },
    ],
    { session },
  );

/** Changes an older version's status, without checking its body: the checks may have grown. */
export async function retire(version, actor, session) {
  await PlacementItem.updateOne(
    { _id: version._id },
    { $set: { status: "archived", archivedAt: new Date() }, $unset: { open: 1 } },
    { session },
  );
  await audit({ actor, action: "content.archived", id: version._id, session });
}
