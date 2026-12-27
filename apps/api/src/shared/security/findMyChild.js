import ConsentRecord from "../../features/accounts/models/ConsentRecord.js";
import AppError from "../AppError.js";
import Child from "../../features/children/models/Child.js";
import { auditIfOtherFamily } from "./auditCrossFamily.js";

/** The parent's child with active consent, or an error. */
export async function activeChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id)))
    throw new AppError(403, "Active consent is required");
  return child;
}

/** The family's child from the address, or null; another family's is audited. */
export async function findMyChild(req, { includePhoto = false } = {}) {
  const query = Child.findOwned(req.params.id, req.family._id).where("status").ne("archived");

  if (includePhoto) {
    query.select("+photoKey");
  }

  const child = await query;

  if (!child) await auditIfOtherFamily(req, req.params.id);

  return child;
}
