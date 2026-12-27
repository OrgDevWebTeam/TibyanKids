import {
  getAdminWeeklyValue,
  setAdminWeeklyValue,
} from "../../progress/controllers/weeklyValueController.js";

import { weeklyValueSchema } from "../../progress/validation/weeklyValueValidation.js";
import {
  clearQuranPlan,
  listQuranPlans,
  saveQuranPlan,
} from "../../quran/controllers/quranPlanController.js";
import {
  listArabicLevels,
  saveArabicOrder,
} from "../../arabic/controllers/arabicOrderController.js";
import {
  playLetterRecording,
  uploadLetterRecording,
} from "../../arabic/controllers/letterRecordingController.js";
import letterUpload from "../../../shared/middleware/letterUpload.js";
import { arabicOrderSchema, planetOrderSchema } from "../validation/planetOrderValidation.js";
import { listPlanets, savePlanetOrder } from "../controllers/planetContentController.js";
import { quranPlanSchema } from "../../quran/validation/quranPlanValidation.js";
import {
  getReferenceSurah,
  listReferenceSurahs,
  uploadReferenceAyah,
} from "../../quran/controllers/referenceRecitationController.js";
import referenceUpload from "../../../shared/middleware/referenceUpload.js";
import {
  createArabicItem,
  deleteArabicItem,
  listArabicItems,
  updateArabicItem,
} from "../../arabic/controllers/arabicItemController.js";
import {
  arabicItemSchema,
  newArabicItemSchema,
  voiceSchema,
} from "../../arabic/validation/arabicItemValidation.js";
import {
  approveVoice,
  listVoiceTakes,
  makeVoiceTakes,
  playVoiceTake,
} from "../../arabic/controllers/arabicVoiceController.js";

import { publicationQueue, schedule, setVisibility } from "../controllers/reviewOperations.js";
import { missions, taskAnswers } from "../controllers/reviewStatistics.js";
import { setTags, taxonomy } from "../controllers/taxonomyController.js";
import {
  approval,
  commentSchema,
  emptySchema,
  comment,
  undo,
  reviewQueue,
} from "../controllers/moderation.js";
import { reviewDashboard } from "../controllers/reviewDashboardController.js";
import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import loadFamily from "../../../shared/middleware/loadFamily.js";
import validate from "../../../shared/middleware/validate.js";
import {
  assignReviewerSchema,
  contentTextsSchema,
  createContentSchema,
  rejectContentSchema,
  translateSchema,
  updateContentSchema,
} from "../validation/contentValidation.js";
import {
  listContent,
  getContent,
  createContent,
  updateContent,
} from "../controllers/contentController.js";
import {
  submitForReview,
  approveContent,
  rejectContent,
  assignReviewer,
  listReviewers,
  getContentProblems,
  publishContent,
  archiveContent,
} from "../controllers/contentReviewController.js";
import {
  listContentHistory,
  createContentVersion,
  listContentVersions,
} from "../controllers/contentVersionController.js";
import { reportContentSchema, decideReportSchema } from "../validation/reportValidation.js";
import {
  reportContent,
  listReports,
  decideReport,
} from "../controllers/contentReportController.js";
import { REVIEWER_ROLES } from "../services/reviewRules.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";

import contentMediaUpload from "../../../shared/middleware/contentMediaUpload.js";
import { uploadContentMedia, getContentMedia } from "../controllers/contentMediaController.js";
import { removePlanetVideo, uploadPlanetVideo } from "../controllers/planetVideoController.js";
import { deleteDraft } from "../controllers/draftController.js";
import {
  saveTexts,
  translateTexts,
  translationStatus,
} from "../controllers/contentTextsController.js";
import { withdrawContent } from "../controllers/withdrawController.js";
import { listSent } from "../controllers/sentController.js";
import planetVideoUpload from "../../../shared/middleware/planetVideoUpload.js";
import { translateLimiter, uploadLimiter } from "../../../shared/middleware/rateLimiter.js";

const router = Router();
router.use(apiLimiter);

const staff = authorize("content_admin", "platform_admin");
const reviewers = authorize(...REVIEWER_ROLES);
const staffAndReviewers = authorize("content_admin", "platform_admin", "reviewer");

router.use(authenticate);

// A child's login always asks with its own id (src/shared/security/childAccess.js).
// A parent who asks for what suits one of their children (?childId=) needs their family loaded.
// Everyone else reads content exactly as before.
const familyWhenAskingForAChild = (req, res, next) =>
  ["parent", "child"].includes(req.user.role) && req.query.childId !== undefined
    ? loadFamily(req, res, next)
    : next();

router.get(
  "/",
  (req, res, next) =>
    req.query.queue === undefined
      ? next()
      : staffAndReviewers(req, res, () => reviewQueue(req, res)),
  familyWhenAskingForAChild,
  listContent,
);
// Content that is wrong or not suitable (SEC-013). Before "/:id", so "reports" is not read as an id.
router.get("/reports", staffAndReviewers, listReports);
router.patch("/reports/:reportId", staffAndReviewers, validate(decideReportSchema), decideReport);
router.post(
  "/:id/reports",
  (req, res, next) => (req.user.role === "child" ? loadFamily(req, res, next) : next()),
  authorize("child", "parent", "teacher", "content_admin", "reviewer", "platform_admin"),
  validate(reportContentSchema),
  reportContent,
);
// Who can be chosen as the reviewer. Before "/:id" as well.
const reviewer = authorize("reviewer");
router.get("/publication-queue", reviewer, publicationQueue);
router.get("/mission-statistics", reviewer, missions);
router.get("/mission-statistics/:id", reviewer, taskAnswers);
router.get("/taxonomy", staffAndReviewers, taxonomy);
router.patch("/:id/publication-date", reviewer, schedule);
router.patch("/:id/visibility", reviewers, setVisibility);
router.patch("/:id/tags", authorize("reviewer"), setTags);
router.get("/review-dashboard", authorize("reviewer"), reviewDashboard);
router.get("/reviewers", staffAndReviewers, listReviewers);
router.get("/sent", staff, listSent);
router.get("/weekly-value", staff, getAdminWeeklyValue);

router.put("/weekly-value", staff, validate(weeklyValueSchema), setAdminWeeklyValue);
// The Quran plan of each checker level (src/features/quran/services/quranPlan.js). Before "/:id" too.
router.get("/quran-plans", staff, listQuranPlans);
router.put("/quran-plans/:level", staff, validate(quranPlanSchema), saveQuranPlan);
router.delete("/quran-plans/:level", staff, clearQuranPlan);
// The reciter's recitation of each surah (docs/contracts/reference-recitations.md). Before "/:id".
router.get("/reference-surahs", staff, listReferenceSurahs);
router.get("/reference-surahs/:surah", staff, getReferenceSurah);
router.put("/reference-surahs/:surah/ayat/:ayah", staff, referenceUpload, uploadReferenceAyah);
// Planets Content: each planet with its content, in the order children get it
router.get("/translate", staff, translationStatus);
router.get("/planets", staff, listPlanets);
router.put("/planets/:planet/order", staff, validate(planetOrderSchema), savePlanetOrder);

// The Arabic planet's levels, each with its items in order (src/features/arabic/services/arabicOrder.js)
router.get("/arabic-levels", staff, listArabicLevels);
router.put("/arabic-levels/:level/order", staff, validate(arabicOrderSchema), saveArabicOrder);
// The content admin's own Arabic items (docs/contracts/arabic-items.md). Before "/:id".
router.get("/arabic-items", staff, listArabicItems);
router.post("/arabic-items", staff, validate(newArabicItemSchema), createArabicItem);
router.put("/arabic-items/:code", staff, validate(arabicItemSchema), updateArabicItem);
router.delete("/arabic-items/:code", staff, deleteArabicItem);
// The name and the sound of a letter the admin added
router.get("/arabic-items/:code/recordings/:kind", staff, playLetterRecording);
router.put("/arabic-items/:code/recordings/:kind", staff, letterUpload, uploadLetterRecording);
// The pet's voice of the admin's words and sentences (docs/contracts/arabic-voice.md)
router.get("/arabic-items/:code/voice-takes", staff, listVoiceTakes);
router.post("/arabic-items/:code/voice-takes", staff, makeVoiceTakes);
router.get("/arabic-items/:code/voice-takes/:seed", staff, playVoiceTake);
router.put("/arabic-items/:code/voice", staff, validate(voiceSchema), approveVoice);
router.get("/:id/problems", staffAndReviewers, getContentProblems);
router.get("/:id/history", staffAndReviewers, listContentHistory);
router.get("/:id/versions", staffAndReviewers, listContentVersions);
router.get("/:id/media", familyWhenAskingForAChild, getContentMedia);
router.get("/:id", familyWhenAskingForAChild, getContent);

// The other language of what the author wrote (services/translate)
router.post("/translate", staff, translateLimiter, validate(translateSchema), translateTexts);
router.post("/", staff, validate(createContentSchema), createContent);
router.patch("/:id", staff, validate(updateContentSchema), updateContent);
router.patch("/:id/submit-review", staff, submitForReview);
router.patch("/:id/withdraw", staff, validate(emptySchema), withdrawContent);
router.patch("/:id/reviewer", staff, validate(assignReviewerSchema), assignReviewer);
router.patch("/:id/approve", reviewers, validate(approval), approveContent);
router.patch("/:id/undo-approval", reviewers, validate(emptySchema), undo);
router.post("/:id/review-comments", reviewers, validate(commentSchema), comment);
router.patch("/:id/texts", reviewers, validate(contentTextsSchema), saveTexts);
router.patch("/:id/reject", reviewers, validate(rejectContentSchema), rejectContent);
router.patch("/:id/publish", staffAndReviewers, publishContent);
router.post("/:id/new-version", staff, createContentVersion);
router.delete("/:id", staff, archiveContent);
router.delete("/:id/draft", staff, deleteDraft);
router.put("/:id/media", staff, uploadLimiter, contentMediaUpload, uploadContentMedia);
router.put("/:id/video", staff, uploadLimiter, planetVideoUpload, uploadPlanetVideo);
router.delete("/:id/video", staff, removePlanetVideo);

export default router;
