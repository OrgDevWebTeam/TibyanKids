// The two languages of content: the author writes one and our own translation service
// (services/translate) writes the other, then the reviewer corrects either before approving.
// docs/contracts/content-translation.md
import Content from "../models/Content.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import { textsOf, writeTexts } from "../services/contentTexts.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";

/** GET /content/translate: whether the author needs to write one language or both. */
export const translationStatus = (req, res) =>
  res.json({ status: "success", available: Boolean(req.app.locals.translateClient) });

/** POST /content/translate: `{ from, to, texts }` gives `{ texts }`, in the same order. */
export async function translateTexts(req, res) {
  const { from, to, texts } = req.body;
  const translated = await req.app.locals.translateClient?.translate({ from, to, texts });
  // The form then asks the author to write both languages
  if (!translated) throw new AppError(503, "Translation is not available right now");
  res.json({ status: "success", texts: translated });
}

/** A story's package, whose challenge has both languages too. */
export const packageOf = (content, session = null) =>
  content.type === "story" ? StoryTask.findOne({ storyId: content._id }).session(session) : null;

/** PATCH /content/:id/texts: the reviewer's wording, while the content is in review. */
export async function saveTexts(req, res) {
  const texts = await inTransaction(async (session) => {
    const content = await Content.findById(req.params.id).session(session);
    if (!content) throw new AppError(404, "Content not found");
    if (content.status !== "in_review") throw new AppError(409, "Content must be in review");
    const pkg = await packageOf(content, session);
    const changed = writeTexts(content, pkg, req.body.texts);
    if (!changed) throw new AppError(400, "A text is unknown or too long");
    if (changed.length > 0) {
      await content.save({ session });
      if (pkg) await pkg.save({ session });
      await recordAudit({
        actor: req.user,
        action: "content.updated",
        target: { type: "Content", id: content._id },
        meta: { field: "texts", reason: `${changed.length} texts` },
        session,
      });
    }
    return textsOf(content, pkg);
  });
  res.json({ status: "success", texts });
}
