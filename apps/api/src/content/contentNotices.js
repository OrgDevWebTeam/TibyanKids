// Tells the author of a piece of content what happened to it: approved, sent back, published or
// reported. Each notice is one sentence and the content's id. The details (the reviewer's notes, the
// report) are read from the content, so nothing private is copied into the inbox.
import Notification from "../Models/Notification.js";

// A content title can be 200 characters, as long as a whole notification
const MAX_TITLE = 100;
const shorten = (title) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title);

const SENTENCES = {
  content_rejected: (title, { notes }) => ({
    en: `Changes requested on "${title}" (notes: ${notes})`,
    ar: `مطلوب تعديلات على "${title}" (عدد الملاحظات: ${notes})`,
  }),
  content_approved: (title) => ({
    en: `"${title}" was approved and is ready to publish`,
    ar: `تمت الموافقة على "${title}" وهو جاهز للنشر`,
  }),
  content_published: (title) => ({
    en: `"${title}" is live`,
    ar: `"${title}" منشور الآن`,
  }),
  content_reported: (title) => ({
    en: `New report on "${title}"`,
    ar: `بلاغ جديد على "${title}"`,
  }),
};

/** One notice for the author, saved with the change itself. Nobody is told what they did themselves. */
export async function tellAuthor({ content, type, actorId, details, session }) {
  // Content imported without an author has nobody to tell. That must never stop a report.
  if (!content.createdBy || content.createdBy.equals(actorId)) return;
  await Notification.create(
    [
      {
        userId: content.createdBy,
        type,
        contentId: content._id,
        title: SENTENCES[type](shorten(content.title), details ?? {}),
      },
    ],
    { session },
  );
}
