import AppError from "../../../shared/AppError.js";
import BillingAccount from "../../billing/models/BillingAccount.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../../billing/models/Payment.js";
import RecoveryCase, { RECOVERY_CHECKS } from "../models/RecoveryCase.js";
import SupportFlag from "../../children/models/SupportFlag.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { familyZone } from "../../../shared/familyZone.js";
import { recoveryDigest, sameDigest } from "../../../shared/security/recoveryCode.js";
import { asActiveAdmin } from "./adminUsers.js";

// Every question the account has an answer for must match, and never fewer than this
const MIN_CHECKS = 4;
export const eligible = { role: "parent", status: "active", emailVerifiedAt: { $ne: null } };

export const refuse = (code, message = "This recovery cannot continue", status = 409) =>
  new AppError(status, message, code);
export const stampOf = (user) =>
  recoveryDigest("account", user._id, user.email, user.tokenVersion ?? 0);
export const statusOf = (found) =>
  found.status === "active" && found.expiresAt <= new Date() ? "expired" : found.status;

export function close(found, status) {
  found.status = status;
  found.newEmail = undefined;
}

export async function audited(req, found, action, session, result) {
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
export async function recordsOf(userId, session = null) {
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
export function identityOf(found, user, { children, receipts, cards }) {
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

export async function show(found) {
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

export function caseId(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw refuse("not_found", "Case not found", 404);
  return String(req.params.id);
}

const casesOf = (userId) => ({ userId: { $eq: String(userId) } });
export const latestCase = (userId) =>
  RecoveryCase.findOne(casesOf(userId)).sort({ createdAt: -1, _id: -1 });

export async function save(found, session) {
  found.version += 1;
  await found.save({ session });
}

/**
 * Runs one step of an open case: only when the case and the account are still the ones the
 * administrator is looking at.
 */
export const run = (req, work) =>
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

export const answer = async (res, { found, extra }) =>
  res.json({ status: "success", ...extra, case: await show(found) });

export async function needIdentity({ found, user, session }) {
  if (!identityOf(found, user, await recordsOf(user._id, session)).complete)
    throw refuse("identity_required");
}
