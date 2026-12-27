import { z } from "zod";
import { NEWS_LIMITS } from "../models/ProductNews.js";
import { HOLDER } from "../../billing/models/Coupon.js";

/** A text of one line. */
const line = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\r\n]*$/, "Must be one line");

const id = z.string().regex(/^[0-9a-f]{24}$/i);

const who = {
  kind: z.enum(["news", "offer", "message"]).default("news"),
  audience: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("all") }),
      z.strictObject({
        type: z.literal("plans"),
        plans: z.array(z.string().regex(HOLDER)).min(1).max(20),
      }),
      z.strictObject({
        type: z.literal("people"),
        ids: z.array(id).min(1).max(NEWS_LIMITS.people),
      }),
    ])
    .default({ type: "all" }),
  // A coupon's code, only and always in an offer
  coupon: z
    .string()
    .regex(/^[A-Z0-9-]{3,20}$/)
    .nullable()
    .default(null),
};

const news = {
  ...who,
  subject: line(NEWS_LIMITS.subject),
  body: z.string().trim().min(1).max(NEWS_LIMITS.body),
  // null: no button
  link: z
    .strictObject({
      label: line(NEWS_LIMITS.label),
      url: z.url({ protocol: /^https$/ }).max(NEWS_LIMITS.url),
    })
    .nullable(),
};

// Only an offer reaches people who did not ask for news, so it is always about a coupon
const checked = (shape) =>
  z
    .strictObject(shape)
    .refine(({ kind, coupon }) => (kind === "offer") === Boolean(coupon), {
      message: "An offer has a coupon, and nothing else has one",
      path: ["coupon"],
    })
    .refine(({ kind, audience }) => kind !== "message" || audience.type === "people", {
      message: "A message goes to chosen people",
      path: ["audience"],
    });

export const countNewsSchema = checked(who);
export const testNewsSchema = checked(news);
export const sendNewsSchema = checked({ ...news, password: z.string().min(1).max(72) });
export const peopleQuery = z.strictObject({ search: z.string().trim().min(2).max(100) });
