// Account recovery for a parent who lost access (docs/contracts/admin-account-recovery.md). Every
// step reads, checks and saves the case in one transaction, so two requests at the same moment can
// neither use a code twice nor skip a limit. Audit events name the account and never the answers,
// the codes, the phone number or an email address.
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import AppError from "../utils/AppError.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import RecoveryCase from "../Models/RecoveryCase.js";
import SupportFlag from "../Models/SupportFlag.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";
import { raiseRecoveryFlag } from "../services/supportFlags.js";
import { recoveryPhone } from "../services/recoveryPhone.js";
import { recordAudit } from "../utils/audit.js";
import { mailer } from "../utils/mailer.js";
import { newRecoveryCode, recoveryDigest, sameDigest } from "../utils/recoveryCode.js";
import { recoveryQuery } from "../validations/recoveryValidation.js";
import { asActiveAdmin } from "./adminUserController.js";
import { sendResetCode } from "./passwordResetController.js";
import { applyFlagChange } from "./supportFlagController.js";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const CASE_MINUTES = 60;
const REQUIRED = 3;
const WRONG_ANSWERS = 5;
const MAX_SENDS = 5;
// attempts: wrong codes in 24 hours for one account
const PROOFS = {
  sms: { digits: 4, minutes: 5, attempts: 3 },
  email: { digits: 6, minutes: 15, attempts: 5 },
};
const SECRETS = "+accountStamp +sms.hash +email.hash";
const eligible = { role: "parent", status: "active", emailVerifiedAt: { $ne: null } };

const refuse = (code, message = "This recovery cannot continue", status = 409) =>
  new AppError(status, message, code);
const lastDay = (times) => times.filter((at) => at.getTime() > Date.now() - DAY);
const stampOf = (user) => recoveryDigest("account", user._id, user.email, user.tokenVersion ?? 0);
const statusOf = (found) =>
  found.status === "active" && found.expiresAt <= new Date() ? "expired" : found.status;

function close(found, status) {
  found.status = status;
  found.newEmail = undefined;
  found.sms.hash = undefined;
  found.email.hash = undefined;
}

async function audited(req, found, action, session, result) {
  const event = await recordAudit({
    actor: req.user,
    action: "recovery." + action,
    target: { type: "User", id: found.userId },
    result,
    session,
  });
  found.history.push({ action, by: req.user._id, at: event.createdAt });
  return event;
}

async function phoneOf(userId) {
  return recoveryPhone.ready ? recoveryPhone.find(userId) : null;
}

async function childrenOf(userId, session = null) {
  const families = await Family.distinct("_id", { parentId: userId }).session(session);
  return Child.find({ familyId: { $in: families }, status: { $ne: "archived" } })
    .select("name dateOfBirth")
    .session(session)
    .lean();
}

function proofView(found, kind) {
  const value = found[kind];
  const sent = lastDay(value.sentAt);
  const last = sent.at(-1);
  // Remaining times and not dates, because the administrator's clock can be wrong
  return {
    verifiedAt: value.verifiedAt ?? null,
    remainingMs:
      value.expiresAt && !value.verifiedAt ? Math.max(0, value.expiresAt - Date.now()) : null,
    resendMs: last ? Math.max(0, last.getTime() + MINUTE - Date.now()) : 0,
    sendsLeft: Math.max(0, MAX_SENDS - sent.length),
    attemptsLeft: Math.max(0, PROOFS[kind].attempts - lastDay(value.failedAt).length),
  };
}

async function show(found) {
  const [user, phone, children, flag, admin] = await Promise.all([
    User.findById(found.userId).select("name email").lean(),
    phoneOf(found.userId),
    childrenOf(found.userId),
    found.flagId ? SupportFlag.findById(found.flagId).select("reference status").lean() : null,
    found.result ? User.findById(found.result.by).select("name").lean() : null,
  ]);
  // No record of a child's school exists, so that check is never available
  const available = { name: !!user?.name, child: children.length > 0, phone: !!phone };
  return {
    id: found._id,
    reference: found.reference,
    version: found.version,
    status: statusOf(found),
    source: found.source,
    reason: found.reason,
    openedAt: found.createdAt,
    remainingMs: Math.max(0, found.expiresAt - Date.now()),
    pausedUntil: found.pausedUntil,
    account: user && {
      id: user._id,
      name: user.name ?? null,
      email: user.email,
      children: children.length,
    },
    flag: flag && { id: flag._id, reference: flag.reference, status: flag.status },
    identity: {
      required: REQUIRED,
      matched: found.matched.length,
      checks: ["name", "child", "phone", "school"].map((key) => ({
        key,
        available: available[key] ?? false,
        matched: found.matched.includes(key),
      })),
    },
    sms: {
      ...proofView(found, "sms"),
      available: !!phone,
      // Only after the caller has named these digits
      ending: phone && found.matched.includes("phone") ? phone.slice(-2) : null,
    },
    newEmail: found.newEmail ?? null,
    email: proofView(found, "email"),
    result: found.result && {
      auditId: found.result.auditId,
      at: found.result.at,
      by: admin?.name ?? null,
      reset: found.result.reset,
      flagResolved: found.result.flagResolved,
    },
  };
}

function caseId(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw refuse("not_found", "Case not found", 404);
  return String(req.params.id);
}

const casesOf = (userId) => ({ userId: { $eq: String(userId) } });
const pausedCase = (userId) =>
  RecoveryCase.findOne({ ...casesOf(userId), pausedUntil: { $gt: new Date() } }).select(
    "pausedUntil",
  );
const latestCase = (userId) =>
  RecoveryCase.findOne(casesOf(userId)).sort({ createdAt: -1, _id: -1 });

/** GET /admin/recovery?userId= : whether recovery can start, and the latest case. */
export async function recoveryStatus(req, res) {
  const query = recoveryQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const userId = String(query.data.userId);
  const user = await User.findOne({ _id: userId, role: "parent" })
    .select("name email status emailVerifiedAt")
    .lean();
  if (!user) throw refuse("not_eligible", "No parent account to recover", 404);
  const [latest, paused, phone] = await Promise.all([
    latestCase(userId),
    pausedCase(userId),
    phoneOf(userId),
  ]);
  res.json({
    status: "success",
    account: { id: user._id, name: user.name ?? null, email: user.email },
    eligible: user.status === "active" && !!user.emailVerifiedAt,
    pausedUntil: paused?.pausedUntil ?? null,
    smsAvailable: !!phone,
    case: latest && (await show(latest)),
  });
}

/** POST /admin/recovery */
export async function openRecovery(req, res) {
  const { userId, flagId, source, reason } = req.body;
  const taken = () => refuse("recovery_active", "A recovery is already open for this account");
  const reference = await RecoveryCase.nextReference();
  let made;
  try {
    made = await asActiveAdmin(req, async (session) => {
      const user = await User.findOne({ ...eligible, _id: { $eq: String(userId) } }).session(
        session,
      );
      if (!user) throw refuse("not_eligible", "This account cannot be recovered here");
      if (flagId) {
        const flag = await SupportFlag.exists({
          _id: { $eq: String(flagId) },
          targetType: "User",
          targetId: { $eq: String(userId) },
          status: { $ne: "resolved" },
        }).session(session);
        if (!flag) throw refuse("flag_unavailable", "This flag is not open for the account");
      }
      if (await pausedCase(userId).session(session))
        throw refuse("recovery_paused", "Recovery is paused for this account");

      const before = await latestCase(userId).select(SECRETS).session(session);
      if (before?.status === "active") {
        if (statusOf(before) === "active") throw taken();
        close(before, "expired");
        await save(before, session);
      }
      // A new case never gives the caller new attempts
      const used = (proof) => ({
        sentAt: lastDay(proof?.sentAt ?? []),
        failedAt: lastDay(proof?.failedAt ?? []),
      });
      const found = new RecoveryCase({
        reference,
        userId,
        flagId,
        source,
        reason,
        openedBy: req.user._id,
        expiresAt: new Date(Date.now() + CASE_MINUTES * MINUTE),
        accountStamp: stampOf(user),
        wrongAnswersAt: lastDay(before?.wrongAnswersAt ?? []),
        sms: used(before?.sms),
        email: used(before?.email),
      });
      await audited(req, found, "started", session);
      await found.save({ session });
      return found;
    });
  } catch (error) {
    if (error.code === 11000) throw taken();
    throw error;
  }
  res.status(201).json({ status: "success", case: await show(made) });
}

async function save(found, session) {
  found.version += 1;
  await found.save({ session });
}

/**
 * Runs one step of an open case: only when the case and the account are still the ones the
 * administrator is looking at.
 */
const run = (req, work) =>
  asActiveAdmin(req, async (session) => {
    const found = await RecoveryCase.findById(caseId(req)).select(SECRETS).session(session);
    if (!found) throw refuse("not_found", "Case not found", 404);
    if (statusOf(found) !== "active") throw refuse("recovery_closed", "This recovery has ended");
    if (found.version !== req.body.version) throw refuse("stale", "Refresh this recovery");
    const user = await User.findOne({ ...eligible, _id: found.userId }).session(session);
    if (!user || !sameDigest(found.accountStamp, stampOf(user)))
      throw refuse("account_changed", "The account changed. Stop and start again");
    const extra = await work({ found, user, session });
    await save(found, session);
    return { found, extra };
  });

const answer = async (res, { found, extra }) =>
  res.json({ status: "success", ...extra, case: await show(found) });

/** The first name, without its case, accents or Arabic vowel marks. */
const firstName = (text) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().split(/\s+/)[0];

async function answerMatches(body, user, session) {
  const missing = () => refuse("check_unavailable", "There is no record to compare with");
  if (body.check === "name") {
    if (!user.name) throw missing();
    return body.matched;
  }
  if (body.check === "child") {
    const children = await childrenOf(user._id, session);
    if (!children.length) throw missing();
    return children.some(
      (child) =>
        firstName(child.name) === firstName(body.firstName) &&
        child.dateOfBirth.toISOString().slice(0, 10) === body.dateOfBirth,
    );
  }
  const phone = body.check === "phone" ? await phoneOf(user._id) : null;
  if (!phone) throw missing();
  return phone.slice(-2) === body.lastDigits;
}

/** POST /admin/recovery/:id/identity */
export async function checkIdentity(req, res) {
  const done = await run(req, async ({ found, user, session }) => {
    const { check } = req.body;
    if (found.sms.verifiedAt) throw refuse("step_done");
    const compared = check !== "name";
    if (compared && lastDay(found.wrongAnswersAt).length >= WRONG_ANSWERS)
      throw refuse("too_many_answers", "Too many wrong answers for this account", 429);
    const matched = await answerMatches(req.body, user, session);
    const before = found.matched.length;
    found.matched = [...found.matched.filter((key) => key !== check), ...(matched ? [check] : [])];
    if (compared && !matched) found.wrongAnswersAt = [...lastDay(found.wrongAnswersAt), new Date()];
    if (before < REQUIRED && found.matched.length >= REQUIRED)
      await audited(req, found, "identity_checked", session);
    return { matched };
  });
  await answer(res, done);
}

function needIdentity(found) {
  if (found.matched.length < REQUIRED) throw refuse("identity_required");
}

/** Saves a new code, sends it, and withdraws it when the service did not take it. */
async function sendCode(req, res, kind, destination, deliver) {
  const rules = PROOFS[kind];
  const code = newRecoveryCode(rules.digits);
  let to;
  const done = await run(req, async (context) => {
    const { found, session } = context;
    needIdentity(found);
    to = await destination(context);
    const proof = found[kind];
    const sent = lastDay(proof.sentAt);
    if (lastDay(proof.failedAt).length >= rules.attempts)
      throw refuse("no_attempts", "No attempts left for this account", 429);
    if (sent.length >= MAX_SENDS || sent.at(-1)?.getTime() > Date.now() - MINUTE)
      throw refuse("wait_to_resend", "Wait before sending another code", 429);
    proof.hash = recoveryDigest(kind, found._id, found.userId, to, code);
    proof.expiresAt = new Date(Date.now() + rules.minutes * MINUTE);
    proof.verifiedAt = undefined;
    proof.sentAt = [...sent, new Date()];
    await audited(req, found, kind + "_code_sent", session);
  });
  try {
    await deliver({ to, code, minutes: rules.minutes });
  } catch (error) {
    console.error("Failed to send a recovery code:", error.message);
    await RecoveryCase.updateOne(
      { _id: done.found._id, version: done.found.version },
      { $unset: { [kind + ".hash"]: "", [kind + ".expiresAt"]: "" }, $inc: { version: 1 } },
    );
    throw refuse("delivery_failed", "The code could not be sent", 503);
  }
  await answer(res, done);
}

async function needPhone(user) {
  const phone = await phoneOf(user._id);
  if (!phone) throw refuse("sms_unavailable", "Recovery by SMS is not available");
  return phone;
}

/** POST /admin/recovery/:id/sms : only to the verified number already on the account. */
export const sendSms = (req, res) =>
  sendCode(
    req,
    res,
    "sms",
    ({ found, user }) => {
      if (found.sms.verifiedAt) throw refuse("step_done");
      return needPhone(user);
    },
    (message) => recoveryPhone.send(message),
  );

/** POST /admin/recovery/:id/email : proves that the caller opens the proposed mailbox. */
export const sendEmail = (req, res) =>
  sendCode(
    req,
    res,
    "email",
    async ({ found, user, session }) => {
      if (!found.sms.verifiedAt) throw refuse("verification_required");
      const email = String(req.body.email);
      if (email === user.email) throw refuse("same_email", "This is already the email", 400);
      if (await User.exists({ email: { $eq: email } }).session(session))
        throw refuse("email_in_use", "This email is used by another account");
      found.newEmail = email;
      return email;
    },
    (message) => mailer.sendRecoveryEmailCode(message),
  );

/** A wrong code is saved too, so it answers normally instead of rolling the transaction back. */
async function verifyCode(req, res, kind, destination, exhausted) {
  const rules = PROOFS[kind];
  const done = await run(req, async (context) => {
    const { found, session } = context;
    needIdentity(found);
    const proof = found[kind];
    if (!proof.hash || !(proof.expiresAt > new Date()))
      throw refuse("code_expired", "Send a new code");
    const to = await destination(context);
    const digest = recoveryDigest(kind, found._id, found.userId, to, String(req.body.code));
    if (!sameDigest(proof.hash, digest)) {
      proof.failedAt = [...lastDay(proof.failedAt), new Date()];
      if (proof.failedAt.length >= rules.attempts) {
        proof.hash = undefined;
        await exhausted?.(context);
      }
      return { verified: false };
    }
    proof.hash = undefined;
    proof.verifiedAt = new Date();
    await audited(req, found, kind + "_verified", session);
    return { verified: true };
  });
  await answer(res, done);
}

/** POST /admin/recovery/:id/sms/verify. The third wrong code pauses recovery, never sign-in. */
export const verifySms = (req, res) =>
  verifyCode(
    req,
    res,
    "sms",
    ({ user }) => needPhone(user),
    async ({ found, session }) => {
      close(found, "verification_failed");
      found.pausedUntil = new Date(Date.now() + DAY);
      found.flagId = await raiseRecoveryFlag(req, found, session);
      await audited(req, found, "verification_failed", session, "failure");
    },
  );

/** POST /admin/recovery/:id/email/verify */
export const verifyEmail = (req, res) =>
  verifyCode(req, res, "email", ({ found }) => found.newEmail);

/** POST /admin/recovery/:id/stop : before anything changed. The limits and the pause stay. */
export async function stopRecovery(req, res) {
  const id = caseId(req);
  const found = await asActiveAdmin(req, async (session) => {
    const open = await RecoveryCase.findById(id).select(SECRETS).session(session);
    if (!open) throw refuse("not_found", "Case not found", 404);
    if (!["active", "verification_failed"].includes(open.status))
      throw refuse("recovery_closed", "This recovery has ended");
    if (open.version !== req.body.version) throw refuse("stale", "Refresh this recovery");
    close(open, "stopped");
    await audited(req, open, "stopped", session);
    await save(open, session);
    return open;
  });
  await answer(res, { found });
}

/**
 * POST /admin/recovery/:id/confirm, after the administrator's password. confirmAdminPassword binds
 * it to the administrator, session, case, account and email; everything else is checked again here.
 */
export async function confirmRecovery(req, res) {
  const { userId, email, note } = req.body;
  // Nobody knows this password: the parent sets their own
  const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10);
  let found;
  try {
    ({ found } = await run(req, async (context) => {
      const { found: open, user, session } = context;
      needIdentity(open);
      if (!open.sms.verifiedAt || !open.email.verifiedAt) throw refuse("verification_required");
      if (String(user._id) !== userId || open.newEmail !== email)
        throw refuse("stale", "Refresh this recovery");
      await needPhone(user);
      const flag =
        open.flagId &&
        (await SupportFlag.findOne({ _id: open.flagId, status: { $ne: "resolved" } })
          .select("version")
          .session(session)
          .lean());
      if (flag && !note) throw refuse("note_required", "Add a resolution note", 400);

      await User.updateOne(
        { _id: user._id },
        {
          $set: { email, emailVerifiedAt: new Date(), passwordHash },
          // Signs out every device, and the children's logins that hang on this account
          $inc: { tokenVersion: 1 },
          // Whatever still opens the account through the old mailbox
          $unset: {
            googleId: "",
            verificationCodeHash: "",
            verificationCodeExpiresAt: "",
            verificationAttempts: "",
            passwordResetHash: "",
            passwordResetExpiresAt: "",
            passwordResetAttempts: "",
            passwordResetSentAt: "",
            emailChangeTo: "",
            emailChangeHash: "",
            emailChangeExpiresAt: "",
            emailChangeAttempts: "",
          },
        },
        { session, runValidators: true },
      );
      if (flag)
        await applyFlagChange(
          req,
          open.flagId,
          "resolved",
          { version: flag.version, outcome: "account_recovered", note },
          session,
        );
      const event = await audited(req, open, "completed", session);
      close(open, "completed");
      open.result = {
        by: req.user._id,
        at: event.createdAt,
        auditId: event._id,
        reset: "pending",
        flagResolved: !!flag,
      };
    }));
  } catch (error) {
    if (error.code === 11000) throw refuse("email_in_use", "This email is used by another account");
    throw error;
  }

  // The account is already recovered, so a failed email does not undo it
  let reset = "failed";
  try {
    if (await sendResetCode(email)) reset = "sent";
  } catch (error) {
    console.error("Failed to send a password reset code:", error.message);
  }
  await RecoveryCase.updateOne({ _id: found._id }, { $set: { "result.reset": reset } });
  found.result.reset = reset;
  res.json({
    status: "success",
    auditId: found.result.auditId,
    auditedAt: found.result.at,
    sessionsRevoked: true,
    case: await show(found),
  });
}
