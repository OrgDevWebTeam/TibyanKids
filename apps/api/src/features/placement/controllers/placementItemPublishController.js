import PlacementBank from "../models/PlacementBank.js";
import PlacementItem from "../models/PlacementItem.js";
import PlanetOrder, { PLACEMENT } from "../../content/models/PlanetOrder.js";
import {
  forgetBank,
  latestRelease,
  problemsOf,
  releaseVersions,
} from "../services/placementBank.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { arrange } from "../../content/services/planetOrder.js";
import {
  DONE,
  EDITABLE,
  audit,
  viewOne,
  findVersion,
  itemProblems,
  APPROVAL_MISSING,
  withVersion,
  withoutVersion,
  notReady,
  sameMoment,
  nextRelease,
  retire,
} from "../services/placementItemHelpers.js";

/** PATCH /placement-items/:id/submit-review: a draft, or a fixed rejected version, to a reviewer. */
export async function submitPlacementItem(req, res) {
  let problems = [];
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only a draft or a rejected version can be sent to review");
    }
    problems = itemProblems(found);
    if (problems.length) return null;

    found.status = "in_review";
    found.submittedAt = new Date();
    await found.save({ session });
    await audit({ actor: req.user, action: "content.submitted", id: found._id, session });
    return found;
  });
  if (!item) return notReady(res, "The placement item is not ready yet", problems);
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * PATCH /placement-items/:id/withdraw: what is in review or approved becomes a draft again, without
 * its approval, so nothing a reviewer did not read is published.
 */
export async function withdrawPlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (DONE.includes(found.status)) {
      throw new AppError(409, "A published or archived version cannot be taken back");
    }
    if (EDITABLE.includes(found.status)) return found;

    found.status = "draft";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.approvalNote = undefined;
    found.submittedAt = undefined;
    await found.save({ session });
    await audit({
      actor: req.user,
      action: "content.updated",
      id: found._id,
      session,
      meta: { reason: "withdrawn" },
    });
    return found;
  });
  res.json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id/approve: a reviewer approves a version they did not write. */
export async function approvePlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (found.status !== "in_review") {
      throw new AppError(409, "Only a version in review can be approved");
    }
    const wrote = [found.createdBy, ...found.authors].some((id) => id?.equals(req.user._id));
    // Refused below, outside this transaction, so the denied attempt is recorded
    if (wrote) return null;

    found.status = "approved";
    found.reviewedBy = req.user._id;
    found.approvedAt = new Date();
    found.approvalNote = req.body.note || undefined;
    found.rejection = undefined;
    await found.save({ session });
    await audit({ actor: req.user, action: "content.approved", id: found._id, session });
    return found;
  });

  if (!item) {
    try {
      await audit({
        actor: req.user,
        action: "access.denied",
        id: req.params.id,
        result: "denied",
        meta: { reason: "Self-approval" },
      });
    } catch (error) {
      console.error("Failed to record audit event:", error.message);
    }
    throw new AppError(403, "You cannot approve a placement item you wrote");
  }
  res.json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id/reject: back to its authors with notes, until it is published. */
export async function rejectPlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (!["in_review", "approved"].includes(found.status)) {
      throw new AppError(409, "Only a version in review or approved can be rejected");
    }
    found.status = "rejected";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.approvalNote = undefined;
    found.rejection = { notes: req.body.notes, by: req.user._id, at: new Date() };
    await found.save({ session });
    // The notes are free text, so they are never copied to the audit log
    await audit({ actor: req.user, action: "content.rejected", id: found._id, session });
    return found;
  });
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * PATCH /placement-items/:id/publish: an approved version goes to children. Its code's published
 * version is archived, and the next release is made, but only when the whole bank still works.
 */
export async function publishPlacementItem(req, res) {
  let problems = [];
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      const found = await findVersion(req.params.id, session);
      if (DONE.includes(found.status)) {
        throw new AppError(409, "This version was already published");
      }
      if (found.status !== "approved") problems = [APPROVAL_MISSING];
      else {
        const release = await latestRelease(session);
        const versions = await releaseVersions(release, session);
        // A turned-off code stays off with its new version, out of the bank
        const older = await PlacementItem.findOne({
          code: found.code,
          status: "published",
        }).session(session);
        const next = older?.inactive ? versions : withVersion(versions, found);
        problems = problemsOf(next);
        if (!problems.length) {
          if (older) await retire(older, req.user, session);
          if (older?.inactive) found.inactive = true;
          found.status = "published";
          found.publishedAt = new Date();
          found.publishedBy = req.user._id;
          await found.save({ session });
          await nextRelease(release, next, "publish", req.user, session);
          await audit({ actor: req.user, action: "content.published", id: found._id, session });
          return found;
        }
      }
      await audit({
        actor: req.user,
        action: "content.published",
        id: found._id,
        session,
        result: "failure",
      });
      return null;
    }),
  );
  if (!item) return notReady(res, "The placement item cannot be published", problems);

  forgetBank();
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * DELETE /placement-items/:id: archives the version; nothing is ever deleted. A published version is
 * taken from the bank, with its version being worked on, only when the bank still works without it.
 */
export async function archivePlacementItem(req, res) {
  let problems = [];
  let changedBank = false;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      changedBank = false;
      const found = await findVersion(req.params.id, session);
      if (found.status === "archived") return found;

      if (found.status !== "published") {
        await retire(found, req.user, session);
        return found;
      }

      const release = await latestRelease(session);
      const versions = await releaseVersions(release, session);
      const next = withoutVersion(versions, found);
      problems = problemsOf(next);
      if (problems.length) {
        await audit({
          actor: req.user,
          action: "content.archived",
          id: found._id,
          session,
          result: "failure",
        });
        return null;
      }

      const working = await PlacementItem.find({ rootId: found.rootId, open: true }).session(
        session,
      );
      for (const version of [found, ...working]) await retire(version, req.user, session);
      // A turned-off version is not in the bank: nothing changes there
      if (!found.inactive) {
        await nextRelease(release, next, "archive", req.user, session);
        changedBank = true;
      }
      return found;
    }),
  );
  if (!item) return notReady(res, "Archiving it would break the placement test", problems);
  if (changedBank) forgetBank();

  res.json({ status: "success", item: await viewOne(await PlacementItem.findById(item._id)) });
}

// --- The order and the switch (Mousa, 2026-12-27) ----------------------------------------------------

/**
 * PUT /placement-items/order: the content admin's order of the codes, as on the Quran planet. In each
 * step the test asks the first question it may in this order (placementFlow.js). The next release
 * follows it at once; codes it does not name stay after it.
 */
export async function savePlacementOrder(req, res) {
  const { codes } = req.body;
  let changedBank = false;
  let saved;
  await sameMoment(() =>
    inTransaction(async (session) => {
      changedBank = false;
      saved = await PlanetOrder.findOneAndUpdate(
        { planet: PLACEMENT },
        { $set: { items: codes, updatedBy: req.user._id } },
        { upsert: true, returnDocument: "after", session },
      );
      const release = await latestRelease(session);
      if (!release) return;
      const versions = await releaseVersions(release, session);
      const ordered = arrange(versions, codes, ({ code }) => code);
      if (ordered.every((version, at) => version._id.equals(versions[at]._id))) return;
      await PlacementBank.create(
        [
          {
            number: release.number + 1,
            items: ordered.map(({ _id }) => _id),
            reason: "order",
            createdBy: req.user._id,
          },
        ],
        { session },
      );
      changedBank = true;
    }),
  );
  await recordAudit({
    actor: req.user,
    action: "planet_order.saved",
    target: { type: "PlanetOrder", id: saved._id },
    meta: { field: PLACEMENT, reason: `${codes.length} items` },
  });
  if (changedBank) forgetBank();
  res.json({ status: "success", codes });
}

/**
 * PATCH /placement-items/:id/active: a reviewer turns a published version off or on, as Taxonomy's
 * switch. Off, it stays published but leaves the bank children get; it is refused when the bank
 * would stop working without it (a step with too few questions for an age band).
 */
export async function setPlacementItemActive(req, res) {
  const { active } = req.body;
  let problems = [];
  let changedBank = false;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      changedBank = false;
      const found = await findVersion(req.params.id, session);
      if (found.status !== "published") {
        throw new AppError(409, "Only a published version can be turned on or off");
      }
      if (active === !found.inactive) return found;
      const release = await latestRelease(session);
      const versions = await releaseVersions(release, session);
      const next = active ? withVersion(versions, found) : withoutVersion(versions, found);
      problems = problemsOf(next);
      if (problems.length) {
        await audit({
          actor: req.user,
          action: "content.updated",
          id: found._id,
          session,
          meta: { field: "inactive", reason: active ? "activated" : "deactivated" },
          result: "failure",
        });
        return null;
      }
      if (active) found.inactive = undefined;
      else found.inactive = true;
      await found.save({ session });
      await nextRelease(release, next, active ? "activate" : "deactivate", req.user, session);
      await audit({
        actor: req.user,
        action: "content.updated",
        id: found._id,
        session,
        meta: { field: "inactive", reason: active ? "activated" : "deactivated" },
      });
      changedBank = true;
      return found;
    }),
  );
  if (!item) return notReady(res, "Turning it off would break the placement test", problems);
  if (changedBank) forgetBank();
  res.json({ status: "success", item: { ...(await viewOne(item)), active: !item.inactive } });
}
