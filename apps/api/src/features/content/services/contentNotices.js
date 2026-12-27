// Tells the author of a piece of content what happened to it (approved, sent back, published or
// reported), and the chosen reviewer that it waits for them. Each notice is one sentence, the
// content's id and, where Ola's Notifications page gives one (tibyan v2, "content admin",
// 217-166464), a fixed line under it. The reviewer's notes and the report's words are never copied
// into the inbox: the list reads the first note from the content for its author.
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";

// A content title can be 200 characters, as long as a whole notification
const MAX_TITLE = 100;
const shorten = (title) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title);

const SENTENCES = {
  content_rejected: (title) => ({
    en: `“${title}” was rejected`,
    ar: `رُفض «${title}»`,
  }),
  content_review_comment: (title) => ({
    en: `New review comment on "${title}"`,
    ar: `تعليق مراجعة جديد على "${title}"`,
  }),
  content_approval_undone: (title) => ({
    en: `"${title}" is back in review`,
    ar: `عاد "${title}" إلى المراجعة`,
  }),
  content_approved: (title) => ({
    en: `“${title}” was approved`,
    ar: `تم اعتماد «${title}»`,
  }),
  content_published: (title) => ({
    en: `“${title}” is live`,
    ar: `«${title}» منشور الآن`,
  }),
  content_reported: (title) => ({
    en: `New report on “${title}”`,
    ar: `بلاغ جديد عن «${title}»`,
  }),
  content_review_requested: (title) => ({
    en: `"${title}" is waiting for your review`,
    ar: `"${title}" بانتظار مراجعتك`,
  }),
};

// The planets by their domain, for "Children can now see it on the Manners planet"
const PLANETS = {
  faith: { en: "Faith", ar: "الإيمان" },
  quran: { en: "Quran", ar: "القرآن" },
  arabic: { en: "Arabic", ar: "العربية" },
  character: { en: "Manners", ar: "الأخلاق" },
  future_skills: { en: "Story", ar: "القصة" },
};

// Who sent a report, as Ola's line names them. Never their name.
const REPORTERS = {
  parent: { en: "A parent", ar: "أبلغ أحد الوالدين" },
  teacher: { en: "A teacher", ar: "أبلغ أحد المعلمين" },
  child: { en: "A child", ar: "أبلغ أحد الأطفال" },
};
const SOMEONE = { en: "Someone", ar: "أبلغ أحدهم" };

// The line under the sentence (Ola's Notifications, 217-166464). Fixed words only.
const LINES = {
  // The reviewer's first note goes before it, read from the content when the list is shown
  content_rejected: () => ({
    en: "Edit it, then resend it to review.",
    ar: "عدّله ثم أعد إرساله للمراجعة.",
  }),
  content_approved: () => ({
    en: "The Review Admin approved it. See it in Approvals, under Approved.",
    ar: "اعتمده مسؤول المراجعة. تجده في الموافقات ضمن المعتمد.",
  }),
  content_published: (content) => {
    const planet = PLANETS[content.domain];
    return planet
      ? {
          en: `Children can now see it on the ${planet.en} planet.`,
          ar: `يمكن للأطفال الآن رؤيته على كوكب ${planet.ar}.`,
        }
      : undefined;
  },
  content_reported: (content, { reporterRole } = {}) => {
    const who = REPORTERS[reporterRole] ?? SOMEONE;
    return {
      en: `${who.en} reported a content issue.`,
      ar: `${who.ar} عن مشكلة في المحتوى.`,
    };
  },
};

// One notice, saved with the change itself. Nobody is told what they did themselves.
async function tell({ userId, content, type, actorId, details, session }) {
  if (!userId || userId.equals(actorId)) return;
  await Notification.create(
    [
      {
        userId,
        type,
        contentId: content._id,
        title: SENTENCES[type](shorten(content.title), details ?? {}),
        details: LINES[type]?.(content, details ?? {}),
      },
    ],
    { session },
  );
}

// The switches on the content admin's Admin profile (tibyan v2 "content admin" 434-168251): Review
// decisions and Reports on my content. Content going live is always told.
const SWITCHES = {
  content_rejected: "reviewDecisions",
  content_approved: "reviewDecisions",
  content_approval_undone: "reviewDecisions",
  content_reported: "contentReports",
};

/**
 * Content imported without an author has nobody to tell. That must never stop a report. An author
 * who turned the kind off is not told either.
 */
export async function tellAuthor(notice) {
  const userId = notice.content.createdBy;
  const name = SWITCHES[notice.type];
  if (userId && name) {
    const off = await User.exists({
      _id: userId,
      [`preferences.notifications.${name}`]: false,
    }).session(notice.session ?? null);
    if (off) return;
  }
  await tell({ ...notice, userId });
}

/** The chosen reviewer, once the content is in review. With nobody chosen, nobody is told. */
export const tellReviewer = ({ content, actorId, session }) =>
  tell({
    userId: content.assignedReviewer,
    content,
    type: "content_review_requested",
    actorId,
    session,
  });
