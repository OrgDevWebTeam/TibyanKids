import Competency from "../models/Competency.js";

/** Gives a new growth record its competency's domain; the competency must be active. */
export async function applyCompetency(doc) {
  // The competency id is immutable, so this only needs to run when the record is first created.
  if (!doc.isNew || !doc.competencyId) return;

  const competency = await Competency.findById(doc.competencyId).select("domain active");

  if (!competency) {
    doc.invalidate("competencyId", "Competency does not exist");
    return;
  }

  if (!competency.active) {
    doc.invalidate("competencyId", "Competency is not active");
    return;
  }

  doc.domain = competency.domain;
}
