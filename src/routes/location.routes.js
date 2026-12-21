import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  getMyLocation,
  getTeamLocations,
  setMyLocationOffline,
  updateMyLocation,
} from "../controllers/location.controller.js";

const router = Router();

router.use(requireAuth);

router.post("/update", updateMyLocation);
router.post("/offline", setMyLocationOffline);
router.get("/me", getMyLocation);
router.get("/team", requireRole(ROLES.OWNER), getTeamLocations);

export default router;
