// The Platform Admin's Emails page (docs/contracts/admin-emails.md): news and offers to
// the people who have product news on, messages to chosen people, and the email about a suspended or deactivated account once more.
import mongoose from "mongoose";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import ProductNews, { NEWS_LIMITS } from "../models/ProductNews.js";
import User from "../../accounts/models/User.js";
import Coupon from "../../billing/models/Coupon.js";
import { mailAccount } from "../../../shared/settings/mailAccount.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { stateOf } from "../../billing/services/coupons.js";
import { nameOf } from "../../billing/services/plans.js";
import {
  countOf,
  couponText,
  liveCoupon,
  plansOfParents,
  READERS,
  REACHABLE,
  recipientsOf,
} from "../services/audience.js";
import { sendNewsSafely } from "../services/productNews.js";
import { stopToken } from "../services/stopToken.js";
import { mailAccountStatus } from "../../../shared/email/accountMails.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { emailTotals } from "../../../shared/email/emailTally.js";
import { mailer } from "../../../shared/email/mailer.js";
import { peopleQuery } from "../validation/adminEmailsValidation.js";
import { holdersNow } from "./adminCouponsController.js";
import { asActiveAdmin, searchFilter } from "../services/adminUsers.js";

const SHOWN = 20;
const FOUND = 10;
const HOUR_MS = 60 * 60 * 1000;
const EMAILS_AN_HOUR = 3;

/** GET /admin/emails */
export async function getEmails(_req, res) {
  const now = new Date();
  const [readers, news, coupons, automatic] = await Promise.all([
    User.countDocuments(READERS),
    ProductNews.find().sort({ createdAt: -1, _id: -1 }).limit(SHOWN).lean(),
    Coupon.find({ turnedOffAt: null }).sort({ createdAt: -1, _id: -1 }).lean(),
    emailTotals(now),
  ]);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    // false: no email provider is set up, so nothing really leaves the server
    real: Boolean(mailAccount()),
    // false: the links in the emails open nothing for the reader, and mailboxes often call them spam
    publicLinks: settings.siteAddress.startsWith("https://"),
    automatic,
    readers,
    limits: NEWS_LIMITS,
    plans: holdersNow().map((key) => ({ key, name: nameOf(key) })),
    coupons: coupons
      .filter((coupon) => stateOf(coupon, now) === "live")
      .map(({ code, percent }) => ({ code, percent })),
    news: news.map(
      ({ _id, kind, audience, coupon, subject, status, total, sent, failed, createdAt }) => ({
        id: _id,
        kind: kind ?? "news",
        audience: audience ?? "all",
        coupon: coupon?.code ?? null,
        subject,
        status,
        total,
        sent,
        failed,
        createdAt,
      }),
    ),
  });
}

/** GET /admin/emails/people?search=: who an email can be sent to, by name or email. */
export async function findPeople(req, res) {
  const query = peopleQuery.safeParse(req.query);
  if (!query.success) throw new AppError(400, "Search with 2 letters or more");
  const users = await User.find({ ...REACHABLE, ...searchFilter(query.data.search) })
    .select("name email role preferences.notifications.productNews preferences.offersStoppedAt")
    .sort({ createdAt: -1, _id: -1 })
    .limit(FOUND)
    .lean();
  const plans = await plansOfParents(users.map(({ _id }) => _id));
  res.set("Cache-Control", "no-store").json({
    status: "success",
    people: users.map((user) => {
      const plan = plans.get(String(user._id));
      return {
        id: user._id,
        name: user.name ?? null,
        email: user.email,
        role: user.role,
        plan: plan && user.role === "parent" ? nameOf(plan.holder) : null,
        productNews: user.preferences?.notifications?.productNews === true,
        offers: user.role === "parent" && !user.preferences?.offersStoppedAt,
      };
    }),
  });
}

/** POST /admin/emails/news/count: how many would get it now. Changes nothing. */
export async function countNews(req, res) {
  const { kind, audience } = req.body;
  const coupon = await liveCoupon(req.body.coupon);
  const total = await countOf(kind, await recipientsOf({ kind, audience, coupon }));
  res.set("Cache-Control", "no-store").json({ status: "success", total });
}

/** POST /admin/emails/news/test: the same email, only to the admin who writes it. */
export async function testNews(req, res) {
  const coupon = couponText(await liveCoupon(req.body.coupon));
  const { email } = await User.findById(req.user._id).select("email").lean();
  let sent;
  try {
    sent = await mailer.sendNewsEmail({
      to: email,
      key: `test/${new mongoose.Types.ObjectId()}`,
      token: stopToken(req.user._id, req.body.kind),
      news: { ...req.body, coupon },
    });
  } catch (error) {
    console.error("A test of product news failed:", error.message);
    throw new AppError(502, "The email could not be sent", "email_failed");
  }
  if (sent === false)
    throw new AppError(409, "The email of this admin is a test address", "test_address");
  res.status(200).json({ status: "success" });
}

/** POST /admin/emails/news: saved with its audit event, then sent after the answer. */
export async function sendProductNews(req, res) {
  const { kind, audience, subject, body, link } = req.body;
  const coupon = await liveCoupon(req.body.coupon);
  const to = await recipientsOf({ kind, audience, coupon });
  const total = await countOf(kind, to);
  // News can be sent before anyone has turned it on: it reaches nobody, and the list says so
  if (total === 0 && kind !== "news")
    throw new AppError(409, "Nobody can get this email", "no_readers");
  const about = [
    String(total),
    ...(kind === "news" ? [] : [kind]),
    ...(audience.type === "all" ? [] : [audience.type]),
    ...(coupon ? [`coupon ${coupon.code}`] : []),
  ].join(", ");
  const { news, event } = await asActiveAdmin(req, async (session) => {
    const [made] = await ProductNews.create(
      [
        {
          kind,
          audience: audience.type,
          to,
          coupon: couponText(coupon),
          subject,
          body,
          link,
          total,
          createdBy: req.user._id,
        },
      ],
      { session },
    );
    const audit = await recordAudit({
      actor: req.user,
      action: "news.sent",
      target: { type: "ProductNews", id: made._id },
      meta: { field: subject, newValue: about, method: "password" },
      session,
    });
    return { news: made, event: audit };
  });
  res
    .status(201)
    .set("Cache-Control", "no-store")
    .json({ status: "success", auditId: event._id, auditedAt: event.createdAt });
  await sendNewsSafely(news._id);
}

/**
 * POST /admin/users/:id/status-email: tells a suspended or deactivated person again, with the reason
 * of that change. It changes no access and only goes to the account's own email, so no password.
 */
export async function resendStatusEmail(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Account not found");
  const user = await User.findById(String(req.params.id))
    .select("email role status emailVerifiedAt")
    .lean();
  if (!user) throw new AppError(404, "Account not found");
  if (user.status === "active") throw new AppError(409, "This account is open", "account_open");
  if (!user.emailVerifiedAt)
    throw new AppError(409, "The email of this account was never verified", "not_verified");

  const about = { targetType: "User", targetId: user._id, result: "success" };
  const [change, lately] = await Promise.all([
    AuditEvent.findOne({ ...about, action: `user.${user.status}` })
      .sort({ createdAt: -1, _id: -1 })
      .select("meta")
      .lean(),
    AuditEvent.countDocuments({
      ...about,
      action: "user.status_emailed",
      createdAt: { $gt: new Date(Date.now() - HOUR_MS) },
    }),
  ]);
  if (lately >= EMAILS_AN_HOUR)
    throw new AppError(429, "Too many emails to this account. Try again in an hour");

  const key = String(new mongoose.Types.ObjectId());
  if (!(await mailAccountStatus(user, { kind: user.status, reason: change?.meta?.reason, key })))
    throw new AppError(502, "The email could not be sent", "email_failed");
  await recordAudit({
    actor: req.user,
    action: "user.status_emailed",
    target: { type: "User", id: user._id },
  });
  res.status(200).json({ status: "success" });
}
