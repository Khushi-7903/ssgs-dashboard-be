import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  checkIn,
  checkOut,
  getMyLogs,
  getTeamLogs,
  updateEntry,
} from "../controllers/attendance.controller.js";

const router = Router();

router.use(requireAuth);

router.post("/check-in", checkIn);
router.post("/check-out", checkOut);
router.patch("/entry", updateEntry);
router.get("/my", getMyLogs);
router.get("/team", requireRole(ROLES.OWNER), getTeamLogs);

export default router;
