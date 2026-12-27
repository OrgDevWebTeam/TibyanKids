import Competency from "../models/Competency.js";
import Content from "../../content/models/Content.js";
import AppError from "../../../shared/AppError.js";
import { listCompetenciesQuery } from "../validation/curriculumValidation.js";
import { competencyCache } from "../../../shared/database/readCaches.js";

/** The competencies, filtered and by page. */
export async function listCompetencies(req, res) {
  const { domain, active, page, limit } = listCompetenciesQuery.parse(req.query);

  const filter = {};
  if (domain) filter.domain = domain;
  if (active !== undefined) filter.active = active;

  const key = JSON.stringify(["list", filter, page, limit]);
  const { competencies, total } = await competencyCache.getOrLoad(key, async () => {
    const [found, count] = await Promise.all([
      Competency.find(filter)
        .sort({ domain: 1, code: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Competency.countDocuments(filter),
    ]);
    return { competencies: found, total: count };
  });

  res.json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
    competencies,
  });
}

/** One competency. */
export async function getCompetency(req, res) {
  const key = JSON.stringify(["one", req.params.id]);
  const competency = await competencyCache.getOrLoad(key, () => Competency.findById(req.params.id));

  if (!competency) {
    throw new AppError(404, "Competency not found");
  }

  res.json({ status: "success", competency });
}

/** Adds a competency. */
export async function createCompetency(req, res) {
  const competency = await Competency.create(req.body);
  competencyCache.clear();

  res.status(201).json({ status: "success", competency });
}

/** Changes a competency. */
export async function updateCompetency(req, res) {
  const competency = await Competency.findById(req.params.id);

  if (!competency) {
    throw new AppError(404, "Competency not found");
  }

  const { domain, name } = req.body;
  // The reviewer changes only which age bands and levels may carry it (Mohammad, 2026-12-26)
  if (req.user.role === "reviewer" && (domain !== undefined || name !== undefined)) {
    throw new AppError(403, "A reviewer can change only the age bands and levels");
  }

  if (domain !== undefined && domain !== competency.domain) {
    const inUse = await Content.exists({ competencies: competency._id });

    if (inUse) {
      throw new AppError(
        409,
        "Cannot change the domain because content already uses this competency",
      );
    }

    competency.domain = domain;
  }

  if (name !== undefined) {
    competency.name = name;
  }

  const { ageBands, levels } = req.body;
  if (ageBands || levels) {
    const conflicts = await Content.exists({
      competencies: competency._id,
      $or: [
        ...(ageBands ? [{ ageBand: { $nin: ageBands } }] : []),
        ...(levels ? [{ level: { $nin: levels } }] : []),
      ],
    });
    if (conflicts) throw new AppError(409, "Rules conflict with mapped content");
    if (ageBands) competency.ageBands = ageBands;
    if (levels) competency.levels = levels;
  }
  await competency.save();
  competencyCache.clear();

  res.json({ status: "success", competency });
}

/** Turns a competency on or off. */
export async function updateCompetencyStatus(req, res) {
  const competency = await Competency.findById(req.params.id);

  if (!competency) {
    throw new AppError(404, "Competency not found");
  }

  const { active } = req.body;

  if (active === false) {
    const usedByPublished = await Content.exists({
      competencies: competency._id,
      status: "published",
    });

    if (usedByPublished) {
      throw new AppError(409, "Cannot deactivate a competency used by published content");
    }
  }

  competency.active = active;
  await competency.save();
  competencyCache.clear();

  res.json({
    status: "success",
    competency,
  });
}
