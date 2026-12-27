// What a platform admin writes: product news, an offer with a coupon, or a message about someone's
// account. The words are typed, so all of them are made safe. News and offers say why they came and
// how to stop them.
import {
  button,
  details,
  greeting,
  heading,
  inMail,
  inText,
  page,
  paragraph,
  section,
  signOff,
} from "./layout.js";
import { dayText } from "./words.js";

const STOP = {
  news: { ar: "إيقاف أخبار المنتج", en: "Stop product news" },
  offer: { ar: "إيقاف العروض", en: "Stop offers" },
};

/** An empty line starts a new paragraph. */
const paragraphsOf = (text) =>
  text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);

const couponRows = ({ code, percent, plans, endsAt }, timeZone) => [
  ["Coupon code", code],
  ["Discount", `${percent}% off one payment`],
  ["Valid for", plans.length ? plans.join(", ") : "All plans"],
  // It ends at the first moment it does not work any more
  ...(endsAt ? [["Valid until", dayText("en", new Date(endsAt.getTime() - 1), timeZone)]] : []),
];
const couponHelp = ({ limited }) =>
  `Enter this code on the Subscription page before you pay. It can be used once per family.${limited ? " The number of families that can use it is limited." : ""}`;

/**
 * All of it is as the admin typed it, in English. `link` is null or `{ label, url }`. `coupon` is null
 * or couponText's (src/features/admin/services/audience.js); without a link, its button opens `plansUrl("en")`.
 * `stopUrl(language)` is the page where the reader stops news, or offers.
 */
export function newsEmail({
  kind = "news",
  subject,
  body,
  link,
  coupon = null,
  timeZone,
  plansUrl,
  stopUrl,
}) {
  const parts = paragraphsOf(body);
  const message = kind === "message";
  const offer = kind === "offer";
  const stop = STOP[kind];
  const rows = coupon ? couponRows(coupon, timeZone) : [];
  const open = link ?? (coupon ? { label: "View plans", url: plansUrl("en") } : null);
  const plain = [
    subject,
    ...(message ? [greeting("en", "anyone")] : []),
    ...parts,
    ...(coupon
      ? [rows.map(([label, value]) => `${label}: ${value}`).join("\n"), couponHelp(coupon)]
      : []),
    ...(open ? [`${open.label}: ${open.url}`] : []),
  ].join("\n\n");
  return {
    subject,
    html: page({
      title: subject,
      preview: message
        ? inMail({ ar: "رسالة من تبيان كيدز", en: "A message from Tibyan Kids" })
        : offer
          ? inMail({ ar: "عرض من تبيان كيدز", en: "An offer from Tibyan Kids" })
          : inMail({ ar: "أخبار من تبيان كيدز", en: "News from Tibyan Kids" }),
      sections: [
        section(
          "en",
          heading(subject) +
            (message ? paragraph(greeting("en", "anyone")) : "") +
            parts.map(paragraph).join("") +
            (coupon ? details(rows) + paragraph(couponHelp(coupon)) : "") +
            (open ? button(open.label, open.url) : "") +
            signOff("en"),
        ),
      ],
      stop: message ? null : { label: stop, url: stopUrl, offer },
    }),
    text: message ? inText(() => plain) : `${inText(() => plain)}${stop.en}: ${stopUrl("en")}\n`,
    // Mail apps show their own "Unsubscribe" with this. An address on a developer's computer works for
    // nobody and makes mailboxes take the email for spam, so it is left out
    ...(message || !stopUrl("en").startsWith("https://")
      ? {}
      : { headers: { "List-Unsubscribe": `<${stopUrl("en")}>` } }),
  };
}
