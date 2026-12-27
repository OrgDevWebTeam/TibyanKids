import { holdFamily, limitsOfFamily, overLimit } from "../billing/planLimits.js";
import { assignedLevel } from "../learner/childLevel.js";
import { tracksOf } from "../learner/tracks.js";
import { journeyWeeks } from "../summaries/journeyWeek.js";
import Child from "../Models/Child.js";
import { activeChild, findMyChild } from "../utils/findMyChild.js";
import { discardChildPhoto } from "../utils/childPhotos.js";
import { discardNameClips, makeNameClips } from "../utils/childNameClips.js";
import { auditIfOtherFamily } from "../utils/auditCrossFamily.js";
import { inTransaction } from "../utils/inTransaction.js";
import { recordAudit } from "../utils/audit.js";
import { deleteChildData, removeChildFiles } from "../privacy/deleteChildData.js";
import { discardChildRecordings } from "../utils/recordingRemoval.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";

export async function createChild(req, res) {
  const familyId = req.family._id;
  const { children: most } = await limitsOfFamily(familyId);
  const child = await inTransaction(async (session) => {
    if (most !== null) {
      await holdFamily(familyId, session);
      const now = await Child.countDocuments({ familyId, status: { $ne: "archived" } }).session(
        session,
      );
      if (now >= most) throw overLimit("The plan has no place for another child");
    }
    const [made] = await Child.create([{ ...req.body, familyId }], { session });
    return made;
  });
  // In the background: saving never waits for the voice
  makeNameClips(req.app.locals.voiceClient, child._id);

  res.status(201).json({ status: "success", child });
}

export async function listChildren(req, res) {
  const children = await Child.find({
    familyId: req.family._id,
    status: { $ne: "archived" },
  })
    .select("+photoKey")
    .sort({ createdAt: -1 });

  const weeks = await journeyWeeks(children);
  res.status(200).json({
    status: "success",
    count: children.length,
    children: children.map((child) => ({
      ...child.toJSON(),
      journeyWeek: weeks.get(String(child._id)),
    })),
  });
}

export async function setPet(req, res) {
  const child = await activeChild(req);
  const saved = await Child.findOneAndUpdate(
    { _id: child._id, familyId: child.familyId, status: "active" },
    { $set: { pet: req.body.pet } },
    { returnDocument: "after" },
  );
  if (!saved) return res.status(404).json({ status: "fail", message: "Child not found" });
  res.json({ status: "success", pet: saved.pet });
}

export async function getChild(req, res) {
  const child = await findMyChild(req, { includePhoto: true });

  if (!child) {
    return res.status(404).json({ status: "fail", message: "Child not found" });
  }

  const weeks = await journeyWeeks([child]);
  res.status(200).json({
    status: "success",
    child: {
      ...child.toJSON(),
      // A beginner, not "not assigned yet", on a plan without the placement test
      level: assignedLevel({ level: child.level, ...(await tracksOf(child)) }),
      journeyWeek: weeks.get(String(child._id)),
    },
  });
}

export async function updateChild(req, res) {
  const child = await findMyChild(req, { includePhoto: true });
  if (!child) {
    return res.status(404).json({ message: "Child not found" });
  }

  // The first Quran or Arabic level is allowed, but a later change needs the teacher's
  // confirmation (BE-16; the Arabic one too since 2026-12-27, Mousa)
  for (const [field, name] of [
    ["quranLevel", "Quran"],
    ["arabicLevel", "Arabic"],
  ]) {
    if (field in req.body && child[field] != null && req.body[field] !== child[field]) {
      return res.status(409).json({
        status: "fail",
        message: `${name} level changes require teacher confirmation`,
      });
    }
  }

  const oldName = child.name;
  child.set(req.body);
  await child.save();
  // A new name needs a new welcome: the old clips go now, the new ones are made in the background
  if (child.name !== oldName) {
    await discardNameClips(child._id);
    makeNameClips(req.app.locals.voiceClient, child._id);
  }
  // A level set by the parent is part of the learner profile (BE-03)
  if ("quranLevel" in req.body || "arabicLevel" in req.body) await refreshLearnerProfile(child._id);

  res.status(200).json({ status: "success", child });
}

export async function archiveChild(req, res) {
  const child = await findMyChild(req);

  if (!child) {
    return res.status(404).json({ message: "Child not found" });
  }

  child.status = "archived";
  await child.save();
  await discardChildPhoto(child._id);
  await discardNameClips(child._id);
  await discardChildRecordings(child._id);

  res.status(200).json({ status: "success", child });
}

/**
 * DELETE /children/:id (BE-13, SEC-015): deletes a child and all their data, for good. Archived
 * children too. The files go first, because they cannot be part of a transaction: if one cannot be
 * removed, nothing else is deleted and the parent can try again. Then the records and the audit
 * event, in one transaction. Only the audit log (ids, no name) and the consent records remain.
 */
export async function deleteChild(req, res) {
  // Not findMyChild: that one leaves out archived children
  const child = await Child.findOne({
    _id: { $eq: String(req.params.id) },
    familyId: req.family._id,
  });
  if (!child) {
    await auditIfOtherFamily(req, req.params.id);
    return res.status(404).json({ status: "fail", message: "Child not found" });
  }

  if (req.body.confirmName !== child.name.trim()) {
    return res.status(400).json({ status: "fail", message: "The name does not match" });
  }

  if (!(await removeChildFiles(child._id))) {
    return res
      .status(503)
      .json({ status: "fail", message: "Could not delete the recordings, try again" });
  }

  await inTransaction(async (session) => {
    await deleteChildData([child._id], session);
    await recordAudit({
      actor: req.user,
      action: "child.deleted",
      target: { type: "Child", id: child._id },
      session,
    });
  });

  res.status(200).json({ status: "success", message: "Child deleted" });
}
