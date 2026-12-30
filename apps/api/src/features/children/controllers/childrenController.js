import { holdFamily, limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import { storedPin } from "../../../shared/security/childPin.js";
import { assignedLevel } from "../../progress/services/childLevel.js";
import { tracksOf } from "../../progress/services/tracks.js";
import { journeyWeeks } from "../../progress/services/journeyWeek.js";
import Child from "../models/Child.js";
import { activeChild, findMyChild } from "../../../shared/security/findMyChild.js";
import { discardChildPhoto } from "../../../shared/storage/childPhotos.js";
import { discardNameClips, makeNameClips } from "../../../shared/storage/childNameClips.js";
import { auditIfOtherFamily } from "../../../shared/security/auditCrossFamily.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { deleteChildData, removeChildFiles } from "../../accounts/services/deleteChildData.js";
import { discardChildRecordings } from "../../../shared/storage/recordingRemoval.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";

/** Adds a child, while the family's plan has a place. */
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
    const { pin, ...fields } = req.body;
    const [made] = await Child.create(
      [{ ...fields, ...(await storedPin(pin)), pinSetAt: new Date(), familyId }],
      { session },
    );
    return made;
  });
  // In the background: saving never waits for the voice
  makeNameClips(req.app.locals.voiceClient, child._id);

  res.status(201).json({ status: "success", child });
}

/** The family's children, newest first. */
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

/** Saves the pet the child picked. */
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

/** One child of the family. */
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

/** Changes a child's details. */
export async function updateChild(req, res) {
  const child = await findMyChild(req, { includePhoto: true });
  if (!child) {
    return res.status(404).json({ message: "Child not found" });
  }

  // The first level is allowed, but a later change needs the teacher (BE-16; Arabic too since 2026-12-27)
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

/** Archives a child. */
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

/** Deletes a child and all their data, for good; archived children too. */
export async function deleteChild(req, res) {
  // The files go first, so it can be tried again. Not findMyChild: that one leaves out archived children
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
