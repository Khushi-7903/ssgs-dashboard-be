import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  getMyAlerts,
  getMyAlertsUnreadCount,
  getNotifications,
  getPendingCount,
  markMyAlertsRead,
  requestTimeChange,
  reviewRequest,
  streamNotifications,
} from "../controllers/notification.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/stream", streamNotifications);
router.post("/time-change", requestTimeChange);
router.get("/my-alerts", getMyAlerts);
router.get("/my-alerts/unread-count", getMyAlertsUnreadCount);
router.patch("/my-alerts/mark-read", markMyAlertsRead);

// Owner-only endpoints
router.get("/", requireRole(ROLES.OWNER), getNotifications);
router.get("/pending-count", requireRole(ROLES.OWNER), getPendingCount);
router.patch("/:id/review", requireRole(ROLES.OWNER), reviewRequest);

export default router;
