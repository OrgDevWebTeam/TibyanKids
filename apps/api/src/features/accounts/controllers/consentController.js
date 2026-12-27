import mongoose from "mongoose";
import Child from "../../children/models/Child.js";
import ConsentRecord from "../models/ConsentRecord.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { auditIfOtherFamily } from "../../../shared/security/auditCrossFamily.js";
import { discardChildPhoto } from "../../../shared/storage/childPhotos.js";
import { discardNameClips } from "../../../shared/storage/childNameClips.js";
import { discardChildRecordings } from "../../../shared/storage/recordingRemoval.js";

/** Saves the parent's consent for a child, or its withdrawal, and opens or closes the child. */
export async function createConsent(req, res) {
  const { childId, status, policyVersion } = req.body;

  const session = await mongoose.startSession();
  let consent;
  let child;

  try {
    await session.withTransaction(async () => {
      child = await Child.findOwned(childId, req.family._id)
        .where("status")
        .ne("archived")
        .session(session);

      if (!child) {
        throw new AppError(404, "Child not found");
      }

      const requiredState = status === "granted" ? "pending_consent" : "active";
      if (child.status !== requiredState) {
        throw new AppError(
          409,
          status === "granted"
            ? "Consent is already granted for this child"
            : "There is no active consent to withdraw",
        );
      }

      [consent] = await ConsentRecord.create(
        [
          {
            guardianId: req.user._id,
            childId: child._id,
            familyId: req.family._id,
            status,
            policyVersion,
            method: "web_form",
          },
        ],
        { session },
      );

      child.status = status === "granted" ? "active" : "pending_consent";
      await child.save({ session });

      await recordAudit({
        actor: req.user,
        action: `consent.${status}`,
        target: { type: "Child", id: child._id },
        session,
      });
    });
  } catch (error) {
    // Logged outside the transaction, because a cancelled transaction would undo the event.
    if (error instanceof AppError && error.statusCode === 404) {
      await auditIfOtherFamily(req, childId);
    }
    throw error;
  } finally {
    await session.endSession();
  }

  // After the transaction: a deleted file cannot be brought back if the transaction is cancelled
  if (status === "withdrawn") {
    await discardChildPhoto(child._id);
    await discardNameClips(child._id);
    await discardChildRecordings(child._id);
  }

  res.status(201).json({
    status: "success",
    consent,
    childStatus: child.status,
  });
}

/** Every consent given or withdrawn for a child. */
export async function listConsents(req, res) {
  const child = await Child.findOwned(req.params.childId, req.family._id);

  if (!child) {
    await auditIfOtherFamily(req, req.params.childId);
    throw new AppError(404, "Child not found");
  }

  const consents = await ConsentRecord.find({
    childId: child._id,
    familyId: req.family._id,
  }).sort({ createdAt: -1, _id: -1 });

  res.json({ status: "success", count: consents.length, consents });
}

/** Whether the child has active consent now. */
export async function getConsentStatus(req, res) {
  const child = await Child.findOwned(req.params.childId, req.family._id);

  if (!child) {
    await auditIfOtherFamily(req, req.params.childId);
    throw new AppError(404, "Child not found");
  }

  const latest = await ConsentRecord.findOne({
    childId: child._id,
    familyId: req.family._id,
  }).sort({ createdAt: -1, _id: -1 });

  res.json({
    status: "success",
    childId: child._id,
    childStatus: child.status,
    hasActiveConsent: latest?.status === "granted",
  });
}
