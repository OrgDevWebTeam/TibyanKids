// The child's PIN (FR-AUTH-002). Only the child's own parent can set, read, remove or check it.
// The error codes and the 423 status are the ones the web app reads (apps/web children-api.ts).
import Child from "../models/Child.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { checkChildPin, readChildPin, storedPin } from "../../../shared/security/childPin.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";

/** The parent's child from the address, or 404. */
async function myChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  return child;
}

/** GET /children/:id/pin: for Child Profile. `pin` is null for one set before it could be shown. */
export async function getChildPin(req, res) {
  const child = await myChild(req);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    hasPin: child.hasPin,
    pin: await readChildPin(child._id),
  });
}

// Sets or changes the PIN. A new PIN also ends a lock and starts the count again.
export async function setChildPin(req, res) {
  const child = await myChild(req);
  const stored = await storedPin(req.body.pin);

  await Child.updateOne(
    { _id: child._id },
    {
      $set: { ...stored, pinSetAt: new Date() },
      $unset: { pinFailedAttempts: "", pinLockedUntil: "" },
    },
  );
  res.status(200).json({ status: "success", hasPin: true });
}

/** Removes the child's PIN. */
export async function removeChildPin(req, res) {
  const child = await myChild(req);

  await Child.updateOne(
    { _id: child._id },
    {
      $set: { pinSetAt: null },
      $unset: { pinHash: "", pinSealed: "", pinFailedAttempts: "", pinLockedUntil: "" },
    },
  );
  res.status(204).end();
}

/** Checks the child's PIN, and locks it after too many wrong tries. */
export async function verifyChildPin(req, res) {
  const child = await myChild(req);
  const { result, attemptsLeft, lockedNow } = await checkChildPin(child._id, req.body.pin);

  if (lockedNow) {
    try {
      await recordAudit({
        actor: req.user,
        action: "child.pin_locked",
        result: "denied",
        target: { type: "Child", id: child._id },
      });
    } catch (error) {
      console.error("Failed to record audit event:", error.message);
    }
  }

  if (result === "accepted") return res.status(200).json({ ok: true });
  if (result === "not_set") {
    return res
      .status(409)
      .json({ status: "fail", error: "pin_not_set", message: "This child has no PIN yet" });
  }
  if (result === "locked") {
    return res.status(423).json({
      status: "fail",
      error: "pin_locked",
      message: "Too many wrong PINs. Try again later",
    });
  }
  res
    .status(400)
    .json({ status: "fail", error: "invalid_pin", message: "Wrong PIN", attemptsLeft });
}
