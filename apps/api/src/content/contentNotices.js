// Tells the author of a piece of content what happened to it (approved, sent back, published or
// reported), and the chosen reviewer that it waits for them. Each notice is one sentence and the
// content's id. The details (the reviewer's notes, the report) are read from the content, so nothing
// private is copied into the inbox.
import Notification from "../Models/Notification.js";

// A content title can be 200 characters, as long as a whole notification
const MAX_TITLE = 100;
const shorten = (title) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title);

const SENTENCES = {
  content_rejected: (title, { notes }) => ({
    en: `Changes requested on "${title}" (notes: ${notes})`,
    ar: `مطلوب تعديلات على "${title}" (عدد الملاحظات: ${notes})`,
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
    en: `"${title}" was approved`,
    ar: `تمت الموافقة على "${title}"`,
  }),
  content_published: (title) => ({
    en: `"${title}" is live`,
    ar: `"${title}" منشور الآن`,
  }),
  content_reported: (title) => ({
    en: `New report on "${title}"`,
    ar: `بلاغ جديد على "${title}"`,
  }),
  content_review_requested: (title) => ({
    en: `"${title}" is waiting for your review`,
    ar: `"${title}" بانتظار مراجعتك`,
  }),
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
      },
    ],
    { session },
  );
}

/** Content imported without an author has nobody to tell. That must never stop a report. */
export const tellAuthor = (notice) => tell({ ...notice, userId: notice.content.createdBy });

/** The chosen reviewer, once the content is in review. With nobody chosen, nobody is told. */
export const tellReviewer = ({ content, actorId, session }) =>
  tell({
    userId: content.assignedReviewer,
    content,
    type: "content_review_requested",
    actorId,
    session,
  });
