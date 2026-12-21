import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { getHistory } from "../controllers/activity.controller.js";

const router = Router();

router.use(requireAuth, requireRole(ROLES.OWNER));
router.get("/", getHistory);

export default router;
