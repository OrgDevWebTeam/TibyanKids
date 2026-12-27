// The content team's placement items (docs/contracts/placement-items.md): write, review, publish and
// archive the questions, passages and reading prompt of the placement test. The review is content's
// (docs/contracts/content-review.md), with its statuses and audit events, except that every version
// needs a reviewer's approval before it is published, and nobody approves what they wrote.
//
// Publishing or archiving makes the next release of the bank (src/features/placement/services/placementBank.js), and
// only when the whole bank still works. A test already open keeps the release it started with.
// A release lists its versions in the content admin's order, which the test follows, and leaves out
// those a reviewer turned off (Mousa, 2026-12-27).
import PlacementItem from "../models/PlacementItem.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { READING_PROMPT_CODE, itemIssues } from "../services/placementFile.js";
import AppError from "../../../shared/AppError.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import {
  DONE,
  EDITABLE,
  audit,
  plain,
  viewOne,
  findVersion,
  sameMoment,
} from "../services/placementItemHelpers.js";

// --- Writing -----------------------------------------------------------------------------------------

const bodyIssues = (issues) =>
  issues.map(({ path, message }) => ({ path: ["body", ...path], message }));

/** The fields of the body an edit changed: their names, never their values. */
function changedFields(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

/** POST /placement-items: a new item, as a draft. Its code was never used by another item. */
export async function createPlacementItem(req, res) {
  const { type, code, body } = req.body;
  if ((type === "reading_prompt") !== (code === READING_PROMPT_CODE)) {
    return invalidInput(res, [
      {
        path: ["code"],
        message: `The reading prompt, and only it, has the code ${READING_PROMPT_CODE}`,
      },
    ]);
  }
  const issues = itemIssues(type, code, body);
  if (issues.length) return invalidInput(res, bodyIssues(issues));

  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      if (await PlacementItem.exists({ code: { $eq: code } }).session(session)) {
        throw new AppError(409, "Another placement item has this code: a code is never used twice");
      }
      const [created] = await PlacementItem.create(
        [
          {
            type,
            code,
            body,
            status: "draft",
            createdBy: req.user._id,
            updatedBy: req.user._id,
            authors: [req.user._id],
          },
        ],
        { session },
      );
      await audit({ actor: req.user, action: "content.created", id: created._id, session });
      return created;
    }),
  );
  res.status(201).json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id: a draft's or a rejected version's new body. */
export async function updatePlacementItem(req, res) {
  const { body } = req.body;
  let issues = [];
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (DONE.includes(found.status)) {
      throw new AppError(409, "A published version cannot be changed: make a new version");
    }
    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Take it back from the review before you change it");
    }
    issues = itemIssues(found.type, found.code, body);
    if (issues.length) return null;

    const fields = changedFields(found.body, body);
    found.body = body;
    found.markModified("body");
    found.updatedBy = req.user._id;
    found.authors.addToSet(req.user._id);
    await found.save({ session });
    await audit({
      actor: req.user,
      action: "content.updated",
      id: found._id,
      session,
      ...(fields.length && { meta: { field: fields.join(",").slice(0, 200) } }),
    });
    return found;
  });
  if (!item) return invalidInput(res, bodyIssues(issues));
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * POST /placement-items/:id/versions: a new draft made from the published version, which stays as it
 * is. One version of an item is worked on at a time.
 */
export async function createPlacementItemVersion(req, res) {
  let working = null;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      const found = await findVersion(req.params.id, session);
      if (found.status !== "published") {
        throw new AppError(409, "Only the published version can have a new version");
      }
      working = await PlacementItem.findOne({ rootId: found.rootId, open: true }).session(session);
      if (working) return null;

      const last = await PlacementItem.findOne({ rootId: found.rootId })
        .sort({ version: -1 })
        .session(session);
      const [created] = await PlacementItem.create(
        [
          {
            type: found.type,
            code: found.code,
            body: structuredClone(plain(found).body),
            status: "draft",
            version: last.version + 1,
            rootId: found.rootId,
            previousVersion: found._id,
            createdBy: req.user._id,
            updatedBy: req.user._id,
            authors: [req.user._id],
          },
        ],
        { session },
      );
      await audit({
        actor: req.user,
        action: "content.version_created",
        id: created._id,
        session,
      });
      return created;
    }),
  );
  if (!item) {
    return res.status(409).json({
      status: "fail",
      message: "This item already has a version being worked on",
      working: { id: working._id, version: working.version, status: working.status },
    });
  }
  res.status(201).json({ status: "success", item: await viewOne(item) });
}
