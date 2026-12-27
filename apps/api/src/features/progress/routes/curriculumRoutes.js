import { Router } from "express";
import authenticate from "../../../shared/middleware/authenticate.js";
import authorize from "../../../shared/middleware/authorize.js";
import validate from "../../../shared/middleware/validate.js";
import {
  createCompetencySchema,
  updateCompetencySchema,
  competencyStatusSchema,
} from "../validation/curriculumValidation.js";
import {
  listCompetencies,
  getCompetency,
  createCompetency,
  updateCompetency,
  updateCompetencyStatus,
} from "../controllers/curriculumController.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import audited from "../../../shared/middleware/audited.js";

const router = Router();
router.use(apiLimiter);

const staff = authorize("content_admin", "platform_admin");

router.use(authenticate);
const editors = authorize("content_admin", "platform_admin", "reviewer");

router.get("/competencies", listCompetencies);
router.get("/competencies/:id", getCompetency);

router.post(
  "/competencies",
  staff,
  validate(createCompetencySchema),
  audited("competency.created", (_req, body) => ({
    target: { type: "Competency", id: body.competency._id },
  })),
  createCompetency,
);
router.patch(
  "/competencies/:id",
  editors,
  validate(updateCompetencySchema),
  audited("competency.updated", (_req, body, fields) => ({
    target: { type: "Competency", id: body.competency._id },
    meta: { field: fields.join(",").slice(0, 200) },
  })),
  updateCompetency,
);
router.patch(
  "/competencies/:id/status",
  editors,
  validate(competencyStatusSchema),
  audited("competency.updated", (_req, body, fields) => ({
    target: { type: "Competency", id: body.competency._id },
    meta: { field: fields.join(",").slice(0, 200) },
  })),
  updateCompetencyStatus,
);

export default router;
