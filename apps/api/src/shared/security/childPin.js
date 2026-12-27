// A child's PIN for opening their profile on a shared device (FR-AUTH-002, decision O-03)
import bcrypt from "bcrypt";
import Child from "../../features/children/models/Child.js";
import { secretBox } from "./secretBox.js";

export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = 15;

// bcrypt, like passwords: a PIN is kept for months, so its hash must stay hard to reverse even
// though only 10,000 PINs exist, and it must not depend on a key that may be rotated.
export const hashPin = (pin) => bcrypt.hash(pin, 10);

const box = secretBox("child PIN");
/** What is kept of a PIN: the hash that checks it, and the encrypted PIN that its parent can read. */
export const storedPin = async (pin) => ({ pinHash: await hashPin(pin), pinSealed: box.lock(pin) });

/** The PIN for the family's parent. null: none, or set before it could be shown. */
export async function readChildPin(childId) {
  const child = await Child.findById(childId).select("+pinHash +pinSealed").lean();
  return child?.pinHash ? box.unlock(child.pinSealed) : null;
}

const PIN_FIELDS = "+pinHash +pinSealed +pinFailedAttempts +pinLockedUntil";

/**
 * Checks a PIN and counts the wrong ones. Gives back one of:
 * "accepted", "wrong", "locked" (now or already), "not_set".
 * `lockedNow` is true only for the try that locked the profile, so it is audited once.
 */
export async function checkChildPin(childId, pin, now = new Date()) {
  const child = await Child.findById(childId).select(PIN_FIELDS);
  if (!child?.pinHash) return { result: "not_set" };
  if (child.pinLockedUntil > now) return { result: "locked" };

  // The lock is over: start counting again
  if (child.pinLockedUntil) {
    await Child.updateOne(
      { _id: childId, pinLockedUntil: child.pinLockedUntil },
      { $set: { pinFailedAttempts: 0 }, $unset: { pinLockedUntil: "" } },
    );
  }

  // The try is counted BEFORE the PIN is checked, in one atomic step that only succeeds while the
  // profile is not locked. Tries sent at the same moment are each counted, so no more than 5 are
  // ever checked before the lock.
  const counted = await Child.findOneAndUpdate(
    {
      _id: childId,
      pinHash: child.pinHash,
      pinLockedUntil: { $exists: false },
      $or: [
        { pinFailedAttempts: { $exists: false } },
        { pinFailedAttempts: { $lt: MAX_PIN_ATTEMPTS } },
      ],
    },
    { $inc: { pinFailedAttempts: 1 } },
    { new: true },
  ).select(PIN_FIELDS);
  if (!counted) return { result: "locked" };

  if (await bcrypt.compare(pin, counted.pinHash)) {
    // A right PIN wipes the count. The condition leaves a PIN changed meanwhile alone.
    await Child.updateOne(
      { _id: childId, pinHash: counted.pinHash },
      // One set before PINs could be shown can be shown from now on
      {
        $set: { pinFailedAttempts: 0, ...(counted.pinSealed ? {} : { pinSealed: box.lock(pin) }) },
      },
    );
    return { result: "accepted" };
  }

  if (counted.pinFailedAttempts >= MAX_PIN_ATTEMPTS) {
    const locked = await Child.updateOne(
      { _id: childId, pinHash: counted.pinHash, pinLockedUntil: { $exists: false } },
      { $set: { pinLockedUntil: new Date(now.getTime() + PIN_LOCK_MINUTES * 60 * 1000) } },
    );
    return { result: "locked", lockedNow: locked.modifiedCount === 1 };
  }

  return { result: "wrong", attemptsLeft: MAX_PIN_ATTEMPTS - counted.pinFailedAttempts };
}
