import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  applyLeave,
  getMyBalance,
  getTeamBalances,
  setYearlyLeaves,
} from "../controllers/leave.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/balance", getMyBalance);
router.post("/apply", applyLeave);

// Owner-only: manage yearly leave allocations
router.get("/team-balances", requireRole(ROLES.OWNER), getTeamBalances);
router.post("/allocate", requireRole(ROLES.OWNER), setYearlyLeaves);

export default router;
