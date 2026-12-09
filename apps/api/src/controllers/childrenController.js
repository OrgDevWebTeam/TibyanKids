import Child from "../Models/Child.js";
import { findMyChild } from "../utils/findMyChild.js";
import { discardChildPhoto } from "../utils/childPhotos.js";
import { discardChildRecordings } from "../utils/recordingRemoval.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";

export async function createChild(req, res) {
  const child = await Child.create({
    ...req.body,
    familyId: req.family._id,
  });

  res.status(201).json({ status: "success", child });
}

export async function listChildren(req, res) {
  const children = await Child.find({
    familyId: req.family._id,
    status: { $ne: "archived" },
  }).sort({ createdAt: -1 });

  res.status(200).json({ status: "success", count: children.length, children });
}

export async function getChild(req, res) {
  const child = await findMyChild(req);

  if (!child) {
    return res.status(404).json({ status: "fail", message: "Child not found" });
  }

  res.status(200).json({ status: "success", child });
}

export async function updateChild(req, res) {
  const child = await findMyChild(req);

  if (!child) {
    return res.status(404).json({ message: "Child not found" });
  }

  // Initial Quran placement is allowed, but subsequent
  // level changes require teacher confirmation (BE-16).
  if (
    "quranLevel" in req.body &&
    child.quranLevel != null &&
    req.body.quranLevel !== child.quranLevel
  ) {
    return res.status(409).json({
      status: "fail",
      message: "Quran level changes require teacher confirmation",
    });
  }

  child.set(req.body);
  await child.save();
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
  await discardChildRecordings(child._id);

  res.status(200).json({ status: "success", child });
}
