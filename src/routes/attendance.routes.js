import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  autoLogin,
  autoLogout,
  checkIn,
  checkOut,
  getMyLogs,
  getTeamLogs,
  getToday,
  updateEntry,
} from "../controllers/attendance.controller.js";

const router = Router();

router.use(requireAuth);

router.post("/check-in", checkIn);
router.post("/check-out", checkOut);
router.post("/auto-login", autoLogin);
router.post("/auto-logout", autoLogout);
router.patch("/entry", requireRole(ROLES.OWNER), updateEntry);
router.get("/today", getToday);
router.get("/my", getMyLogs);
router.get("/team", requireRole(ROLES.OWNER), getTeamLogs);

export default router;
