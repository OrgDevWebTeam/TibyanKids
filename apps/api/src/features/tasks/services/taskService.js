// The family loop (FR-FAM-001 to FR-FAM-003): a task is assigned to a child, a parent observes it,
// the child reflects on it. The rules are in familyLoopRules.js, the choice of task is in
// selectTask.js (ADR-0008). This file is the only place that touches the database for it.

import AppError from "../../../shared/AppError.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { platformZone } from "../../../shared/settings/platformZone.js";
import ChildReflection from "../../children/models/ChildReflection.js";
import TaskAssignment from "../models/TaskAssignment.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import { recordObservationEvidence } from "../../progress/services/growthService.js";
import { assignmentStatus } from "./familyLoopRules.js";
import { feedPet } from "./taskMeals.js";

// The assignment, but only if it belongs to this child in this family
async function findAssignment(child, assignmentId) {
  const assignment = await TaskAssignment.findOne({
    // A request value is turned into text, and compared as a value only (never as an operator)
    _id: { $eq: String(assignmentId) },
    childId: child._id,
    familyId: child.familyId,
  });
  if (!assignment) throw new AppError(404, "Task not found");
  return assignment;
}

/**
 * A parent says what they saw. In one transaction: the observation is saved, the task is
 * marked completed, the pet is fed when the child did it, and the evidence is recorded
 * (FR-FAM-002). Only a parent can do this, and never for a task linked to content: that one is done
 * with its content. Sending the same
 * clientObservationId again returns the first result instead of saving twice.
 * Returns { observation, evidence, duplicate }.
 */
export async function observeTask({
  child,
  assignmentId,
  userId,
  status,
  note,
  clientObservationId,
  zone = platformZone(),
}) {
  const assignment = await findAssignment(child, assignmentId);
  if (assignment.link?.kind) {
    throw new AppError(409, "This task is done when the child finishes its content");
  }
  if (assignment.forParent) {
    throw new AppError(409, "This is a suggestion for the parent, not something the child did");
  }

  const existing = async () => {
    if (!clientObservationId) return null;
    const found = await ParentObservation.findOne({
      familyId: child.familyId,
      clientObservationId: { $eq: String(clientObservationId) },
    });
    if (!found) return null;
    if (!found.assignmentId.equals(assignment._id)) {
      throw new AppError(409, "This clientObservationId was used for another task");
    }
    return { observation: found, evidence: [], duplicate: true };
  };

  const repeated = await existing();
  if (repeated) return repeated;

  const current = assignmentStatus(assignment);
  if (current === "completed") throw new AppError(409, "This task was already observed");
  if (current === "expired") throw new AppError(409, "This task has expired");

  try {
    return await inTransaction(async (session) => {
      const [observation] = await ParentObservation.create(
        [
          {
            familyId: child.familyId,
            childId: child._id,
            assignmentId: assignment._id,
            observedBy: userId,
            status,
            note,
            clientObservationId,
          },
        ],
        { session },
      );

      assignment.completedAt = observation.createdAt;
      // "Not yet" closes the task without a meal
      if (status !== "not_observed") {
        await feedPet(child, assignment, { at: observation.createdAt, zone, session });
      }
      await assignment.save({ session });

      const evidence = await recordObservationEvidence(observation, { session });
      return { observation, evidence, duplicate: false };
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Two requests arrived together: the other one won
    const raced = await existing();
    if (raced) return raced;
    throw new AppError(409, "This task was already observed");
  }
}

/**
 * The parent did what was suggested to them. Nothing is recorded about the child: no observation, no
 * evidence and no meal. Doing it again gives the same answer. Returns { assignment, duplicate }.
 */
export async function finishSuggestion({ child, assignmentId }) {
  if (child.status !== "active") throw new AppError(403, "Active child consent is required");
  const assignment = await findAssignment(child, assignmentId);
  if (!assignment.forParent) {
    throw new AppError(409, "Only a suggestion for the parent is marked done");
  }
  const now = new Date();
  const saved = await TaskAssignment.findOneAndUpdate(
    { _id: assignment._id, completedAt: null, expiresAt: { $gt: now } },
    { $set: { completedAt: now } },
    { returnDocument: "after" },
  );
  if (saved) return { assignment: saved, duplicate: false };

  const current = await findAssignment(child, assignmentId);
  if (!current.completedAt) throw new AppError(409, "This task has expired");
  return { assignment: current, duplicate: true };
}

/**
 * The child says how the task felt. One reflection per task, never evidence. Sending the same
 * choice again returns the first reflection (a safe retry); a different choice is refused.
 * Returns { reflection, duplicate }.
 */
export async function reflectOnTask({ child, assignmentId, choice }) {
  const assignment = await findAssignment(child, assignmentId);

  const existing = async () => {
    const found = await ChildReflection.findOne({ assignmentId: assignment._id });
    if (!found) return null;
    if (found.choice !== choice) {
      throw new AppError(409, "This task already has a different reflection");
    }
    return { reflection: found, duplicate: true };
  };

  const repeated = await existing();
  if (repeated) return repeated;

  if (assignmentStatus(assignment) === "expired") {
    throw new AppError(409, "This task has expired");
  }

  try {
    const reflection = await ChildReflection.create({
      familyId: child.familyId,
      childId: child._id,
      assignmentId: assignment._id,
      choice,
    });
    return { reflection, duplicate: false };
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Two requests arrived together: the other one won
    const raced = await existing();
    if (raced) return raced;
    throw error;
  }
}

export async function addTaskNote({ child, assignmentId, userId, note }) {
  if (child.status !== "active") {
    throw new AppError(403, "Active child consent is required");
  }

  const assignment = await findAssignment(child, assignmentId);

  if (assignmentStatus(assignment) !== "completed") {
    throw new AppError(409, "The task must be observed first");
  }

  const now = new Date();
  if (now.getTime() - assignment.completedAt.getTime() >= 24 * 60 * 60 * 1000) {
    throw new AppError(409, "The note window has expired");
  }

  const scope = {
    assignmentId: assignment._id,
    childId: child._id,
    familyId: child.familyId,
  };

  const observation = await ParentObservation.findOneAndUpdate(
    {
      ...scope,
      additionalNote: { $exists: false },
    },
    {
      $set: {
        additionalNote: note,
        additionalNoteAt: now,
        additionalNoteBy: userId,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (observation) return observation;

  const existing = await ParentObservation.findOne(scope);

  if (!existing) {
    throw new AppError(404, "Observation not found");
  }

  if (existing.additionalNote === note) {
    return existing;
  }

  throw new AppError(409, "An additional note already exists");
}
