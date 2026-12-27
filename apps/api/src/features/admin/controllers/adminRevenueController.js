// The Platform Admin's Revenue page (docs/contracts/admin-revenue.md): the totals, and the payments
// behind them. The only thing it changes is a refund, after the password.
import { z } from "zod";
import Payment from "../../billing/models/Payment.js";
import { atOneMoment } from "../../billing/services/accountTypes.js";
import { CURRENCY } from "../../billing/services/planLines.js";
import {
  couponsIn,
  isTest,
  moneyByDay,
  moneyRecords,
  newUsers,
  openedOn,
  received,
  subscribedUsers,
} from "../../billing/services/revenue.js";
import {
  MAX_DAYS,
  PERIODS,
  comparedWith,
  daysIn,
  groupingOf,
  groupsOf,
  lastIsOpen,
  periodDays,
} from "../../billing/services/revenuePeriods.js";
import { refundPayment } from "../../billing/services/refunds.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { dayOf } from "../../../shared/days.js";

const query = z.union([
  z.strictObject({ period: z.enum(PERIODS).default("all") }),
  z.strictObject({ from: z.iso.date(), to: z.iso.date() }),
]);

/** The four numbers of one range, and the days they come from. */
async function figures(session, range, timeZone) {
  const money = await moneyByDay(session, range, timeZone);
  const own = money.filter((row) => row.currency === CURRENCY);
  const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
  return {
    money,
    own,
    values: {
      revenue: sum(own, "amount"),
      newUsers: await newUsers(session, range, timeZone),
      subscribedUsers: await subscribedUsers(session, range, timeZone),
      payments: sum(own, "payments"),
    },
  };
}

/** The other currencies of a range: how many payments, and what they come to. */
function otherCurrencies(money) {
  const others = new Map();
  for (const { currency, amount, payments } of money) {
    if (currency === CURRENCY) continue;
    const so = others.get(currency) ?? { currency, payments: 0, amount: 0 };
    so.payments += payments;
    so.amount += amount;
    others.set(currency, so);
  }
  return [...others.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * GET /admin/revenue?period=all|week|month|year, or ?from=&to= with two days. Everything in an
 * answer is read at one moment, and every day is the platform's.
 */
export async function getRevenue(req, res) {
  const parsed = query.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { timeZone } = settings;
  const today = dayOf(new Date(), timeZone);
  const { period = "custom", from, to } = parsed.data;
  const refuse = (field, message) => invalidInput(res, [{ path: [field], message }]);
  if (period === "custom") {
    if (to < from) return refuse("to", "The last day is before the first");
    if (to > today) return refuse("to", "The last day is in the future");
    if (daysIn({ from, to }) > MAX_DAYS) return refuse("from", "At most ten years");
  }

  const answer = await atOneMoment(async (session) => {
    const opened = await openedOn(session, timeZone);
    const range = period === "custom" ? { from, to } : periodDays(period, today, opened ?? today);
    const now = await figures(session, range, timeZone);
    const before = comparedWith(period, range);
    // Half a period would make the growth look bigger than it is
    const known = before && opened !== null && opened <= before.from;
    const previous = known ? (await figures(session, before, timeZone)).values : null;

    const grouping = groupingOf(period, range, today);
    const groups = groupsOf(grouping, range);
    const points = groups.map((group) => ({ ...group, amount: 0 }));
    for (const { day, amount } of now.own)
      points.find((point) => point.from <= day && day <= point.to).amount += amount;

    return {
      range,
      openedOn: opened,
      values: now.values,
      comparison: before && { ...before, values: previous },
      grouping,
      points,
      lastIsOpen: lastIsOpen(grouping, groups, today),
      empty: now.own.length === 0,
      coupons: await couponsIn(session, range, timeZone, CURRENCY),
      otherCurrencies: otherCurrencies(now.money),
      hasRevenue: !!(await Payment.exists({ ...received(), currency: CURRENCY }).session(session)),
      // Payments from before the platform noted whether the money was real
      unknownPayments: await Payment.countDocuments({
        status: { $in: ["paid", "refunded"] },
        mode: null,
      }).session(session),
    };
  });
  res.set("Cache-Control", "no-store").json({
    status: "success",
    period,
    today,
    timeZone,
    currency: CURRENCY,
    test: isTest(),
    ...answer,
  });
}

const recordsQuery = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .refine(({ from, to }) => from <= to, {
    path: ["to"],
    message: "The last day is before the first",
  });
const RECORDS = 10;

/** GET /admin/revenue/payments?from=&to=&page= : the days are the `range` of the answer above. */
export async function getRevenuePayments(req, res) {
  const parsed = recordsQuery.safeParse(req.query);
  if (!parsed.success) return invalidInput(res, parsed.error.issues);
  const { page, ...range } = parsed.data;
  const { timeZone } = settings;
  const { total, items } = await atOneMoment((session) =>
    moneyRecords(session, { range, timeZone, currency: CURRENCY, page, limit: RECORDS }),
  );
  res.set("Cache-Control", "no-store").json({
    status: "success",
    timeZone,
    currency: CURRENCY,
    items,
    total,
    page,
    pages: Math.ceil(total / RECORDS),
    limit: RECORDS,
  });
}

/** POST /admin/revenue/payments/:id/refund, after the password. The plan stays as it is. */
export async function refundRevenuePayment(req, res) {
  const { amountCents, refundedCents } = req.body;
  const { status, payment } = await refundPayment(req.app.locals.paypalClient, {
    id: String(req.params.id),
    amountCents,
    refundedCents,
  });
  const inAll = (cents) => `${(cents / 100).toFixed(2)} ${payment.currency}`;
  const event = await recordAudit({
    actor: req.user,
    action: "payment.refunded",
    target: { type: "Payment", id: payment._id },
    meta: {
      field: `refund ${payment.receiptNumber ?? ""}`.trim(),
      oldValue: inAll(refundedCents),
      newValue: inAll(refundedCents + amountCents) + (status === "waiting" ? " (waiting)" : ""),
      method: "password",
    },
  });
  res.set("Cache-Control", "no-store").json({
    status: "success",
    refund: status,
    auditId: event?._id,
    auditedAt: event?.createdAt,
  });
}
