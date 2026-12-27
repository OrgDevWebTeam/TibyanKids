// Account recovery for a parent who lost access (docs/contracts/admin-account-recovery.md). Every
// step reads, checks and saves the case in one transaction, so two requests at the same moment can
// both change the account. Audit events name the account and never the answers or an email address.
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import BillingAccount from "../../billing/models/BillingAccount.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../../billing/models/Payment.js";
import RecoveryCase, { RECOVERY_CHECKS } from "../models/RecoveryCase.js";
import SupportFlag from "../../children/models/SupportFlag.js";
import User from "../../accounts/models/User.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { dayOf } from "../../../shared/days.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { familyZone } from "../../../shared/familyZone.js";
import { mailer } from "../../../shared/email/mailer.js";
import { recoveryDigest, sameDigest } from "../../../shared/security/recoveryCode.js";
import { recoveryQuery } from "../validation/recoveryValidation.js";
import { asActiveAdmin } from "./adminUserController.js";
import { sendResetCode } from "../../accounts/controllers/passwordResetController.js";
import { applyFlagChange } from "../../children/controllers/supportFlagController.js";

const MINUTE = 60 * 1000;
const CASE_MINUTES = 60;
// Every question the account has an answer for must match, and never fewer than this
const MIN_CHECKS = 4;
const eligible = { role: "parent", status: "active", emailVerifiedAt: { $ne: null } };

const refuse = (code, message = "This recovery cannot continue", status = 409) =>
  new AppError(status, message, code);
const stampOf = (user) => recoveryDigest("account", user._id, user.email, user.tokenVersion ?? 0);
const statusOf = (found) =>
  found.status === "active" && found.expiresAt <= new Date() ? "expired" : found.status;

function close(found, status) {
  found.status = status;
  found.newEmail = undefined;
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

const lastFour = (label) => /•••• (\d{4})(?!\d)/.exec(label ?? "")?.[1];

/** What the account's answers are compared with: its children, receipts and cards. */
async function recordsOf(userId, session = null) {
  const family = await Family.findOne({ parentId: userId })
    .select("timeZone")
    .session(session)
    .lean();
  if (!family) return { children: [], receipts: [], cards: [] };
  const children = await Child.find({ familyId: family._id, status: { $ne: "archived" } })
    .select("name dateOfBirth")
    .session(session)
    .lean();
  const receipts = await Payment.find({ familyId: family._id, receiptNumber: { $exists: true } })
    .select("receiptNumber paidAt paidWith")
    .session(session)
    .lean();
  const billing = await BillingAccount.findOne({ familyId: family._id })
    .select("methods.label")
    .session(session)
    .lean();
  const labels = [
    ...(billing?.methods ?? []).map((method) => method.label),
    ...receipts.map((receipt) => receipt.paidWith),
  ];
  return {
    children,
    receipts,
    cards: [...new Set(labels.map(lastFour).filter(Boolean))],
    timeZone: familyZone(family),
  };
}

/** Which questions this account can be asked, and whether all of them matched. */
function identityOf(found, user, { children, receipts, cards }) {
  const available = {
    name: !!user?.name,
    email: !!user,
    child: children.length > 0,
    children: children.length > 0,
    payment: receipts.length > 0 || cards.length > 0,
  };
  const checks = RECOVERY_CHECKS.map((key) => ({
    key,
    available: available[key],
    matched: available[key] && found.matched.includes(key),
  }));
  const required = Math.max(MIN_CHECKS, checks.filter((check) => check.available).length);
  const matched = checks.filter((check) => check.matched).length;
  return { required, matched, checks, complete: matched >= required };
}

async function show(found) {
  const [user, records, flag, admin] = await Promise.all([
    User.findById(found.userId).select("name email").lean(),
    recordsOf(found.userId),
    found.flagId ? SupportFlag.findById(found.flagId).select("reference status").lean() : null,
    found.result ? User.findById(found.result.by).select("name").lean() : null,
  ]);
  const { complete, ...identity } = identityOf(found, user, records);
  return {
    id: found._id,
    reference: found.reference,
    version: found.version,
    status: statusOf(found),
    source: found.source,
    reason: found.reason,
    openedAt: found.createdAt,
    remainingMs: Math.max(0, found.expiresAt - Date.now()),
    account: user && {
      id: user._id,
      name: user.name ?? null,
      email: user.email,
      // One of the answers, so not before the caller gave them all
      children: complete ? records.children.length : null,
    },
    flag: flag && { id: flag._id, reference: flag.reference, status: flag.status },
    identity: {
      ...identity,
      // Which of the two payment questions can be asked
      payment: { receipt: records.receipts.length > 0, card: records.cards.length > 0 },
    },
    newEmail: found.newEmail ?? null,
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
  const latest = await latestCase(userId);
  res.json({
    status: "success",
    account: { id: user._id, name: user.name ?? null, email: user.email },
    eligible: user.status === "active" && !!user.emailVerifiedAt,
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
        const flag = await SupportFlag.findOne({
          _id: { $eq: String(flagId) },
          targetType: "User",
          targetId: { $eq: String(userId) },
          status: { $ne: "resolved" },
        }).session(session);
        if (!flag) throw refuse("flag_unavailable", "This flag is not open for the account");
        if (!flag.owner?.equals(req.user._id))
          throw refuse("not_owner", "Only the assigned admin can handle this flag", 403);
      }

      const before = await latestCase(userId).select("+accountStamp").session(session);
      if (before?.status === "active") {
        if (statusOf(before) === "active") throw taken();
        close(before, "expired");
        await save(before, session);
      }
      const found = new RecoveryCase({
        reference,
        userId,
        flagId,
        source,
        reason,
        openedBy: req.user._id,
        expiresAt: new Date(Date.now() + CASE_MINUTES * MINUTE),
        accountStamp: stampOf(user),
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
    const found = await RecoveryCase.findById(caseId(req)).select("+accountStamp").session(session);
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

/** The whole name, without its case, accents, Arabic vowel marks or extra spaces. */
const plainName = (text) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");

/** The day of a payment, as a receipt or the app can show it. */
const daysOf = (at, timeZone) =>
  [timeZone, settings.timeZone, "UTC"].map((zone) => dayOf(at, zone));

function answerMatches(body, user, { children, receipts, cards, timeZone }) {
  const missing = () => refuse("check_unavailable", "There is no record to compare with");
  if (body.check === "name") {
    if (!user.name) throw missing();
    return body.matched;
  }
  if (body.check === "email") return body.email === user.email;
  if (body.check === "payment") {
    if (body.cardDigits) {
      if (!cards.length) throw missing();
      return cards.includes(body.cardDigits);
    }
    if (!receipts.length) throw missing();
    return receipts.some(
      ({ receiptNumber, paidAt }) =>
        receiptNumber === body.receiptNumber && daysOf(paidAt, timeZone).includes(body.paidOn),
    );
  }
  if (!children.length) throw missing();
  if (body.check === "children") return children.length === body.count;
  // The first child is the oldest one, or one of twins
  const first = Math.min(...children.map((child) => child.dateOfBirth.getTime()));
  return children.some(
    (child) =>
      child.dateOfBirth.getTime() === first &&
      plainName(child.name) === plainName(body.childName) &&
      child.dateOfBirth.toISOString().slice(0, 10) === body.dateOfBirth,
  );
}

/** POST /admin/recovery/:id/identity */
export async function checkIdentity(req, res) {
  const done = await run(req, async ({ found, user, session }) => {
    const { check } = req.body;
    const records = await recordsOf(user._id, session);
    const matched = answerMatches(req.body, user, records);
    const before = identityOf(found, user, records).complete;
    found.matched = [...found.matched.filter((key) => key !== check), ...(matched ? [check] : [])];
    if (!before && identityOf(found, user, records).complete)
      await audited(req, found, "identity_checked", session);
    return { matched };
  });
  await answer(res, done);
}

async function needIdentity({ found, user, session }) {
  if (!identityOf(found, user, await recordsOf(user._id, session)).complete)
    throw refuse("identity_required");
}

/**
 * POST /admin/recovery/:id/email : the address the parent signs in with from now on. The
 * administrator confirms it with the caller, so no code goes to it before the account changes.
 */
export async function setEmail(req, res) {
  const email = String(req.body.email);
  const done = await run(req, async (context) => {
    const { found, user, session } = context;
    await needIdentity(context);
    if (email === user.email) throw refuse("same_email", "This is already the email", 400);
    if (await User.exists({ email: { $eq: email } }).session(session))
      throw refuse("email_in_use", "This email is used by another account");
    found.newEmail = email;
    // Never the address: it is personal data
    await recordAudit({
      actor: req.user,
      action: "recovery.email_proposed",
      target: { type: "User", id: found.userId },
      session,
    });
  });
  await answer(res, done);
}

/** POST /admin/recovery/:id/stop : before anything changed. */
export async function stopRecovery(req, res) {
  const id = caseId(req);
  const found = await asActiveAdmin(req, async (session) => {
    const open = await RecoveryCase.findById(id).select("+accountStamp").session(session);
    if (!open) throw refuse("not_found", "Case not found", 404);
    if (open.status !== "active") throw refuse("recovery_closed", "This recovery has ended");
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
  let oldEmail;
  try {
    ({ found } = await run(req, async (context) => {
      const { found: open, user, session } = context;
      oldEmail = user.email;
      await needIdentity(context);
      if (String(user._id) !== userId || open.newEmail !== email)
        throw refuse("stale", "Refresh this recovery");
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
          // Verified at once: emailVerifiedAt stays the day the parent first joined
          $set: { email, passwordHash },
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
    if (await sendResetCode(email, { recovered: true })) reset = "sent";
  } catch (error) {
    console.error("Failed to send a password reset code:", error.message);
  }
  // So the owner of the old address finds out when it was not them
  try {
    await mailer.sendEmailChangedNotice({ to: oldEmail });
  } catch (error) {
    console.error("Failed to send the email change notice:", error.message);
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
