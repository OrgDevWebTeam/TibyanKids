import { Router } from "express";
import authenticate from "../middlewares/authenticate.js";
import authorize from "../middlewares/authorize.js";
import validate from "../middlewares/validate.js";
import {
  createCompetencySchema,
  updateCompetencySchema,
  competencyStatusSchema,
} from "../validations/curriculumValidation.js";
import {
  listCompetencies,
  getCompetency,
  createCompetency,
  updateCompetency,
  updateCompetencyStatus,
} from "../controllers/curriculumController.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";

const router = Router();
router.use(apiLimiter);

const staff = authorize("content_admin", "platform_admin");

router.use(authenticate);
const editors = authorize("content_admin", "platform_admin", "reviewer");

router.get("/competencies", listCompetencies);
router.get("/competencies/:id", getCompetency);

router.post("/competencies", staff, validate(createCompetencySchema), createCompetency);
router.patch("/competencies/:id", editors, validate(updateCompetencySchema), updateCompetency);
router.patch(
  "/competencies/:id/status",
  editors,
  validate(competencyStatusSchema),
  updateCompetencyStatus,
);

export default router;
