import { Router } from "express";
import mongoose from "mongoose";
import authRoutes from "./auth.routes.js";
import userRoutes from "./user.routes.js";
import activityRoutes from "./activity.routes.js";
import attendanceRoutes from "./attendance.routes.js";
import leaveRoutes from "./leave.routes.js";
import notificationRoutes from "./notification.routes.js";
import locationRoutes from "./location.routes.js";
import inquiryRoutes from "./inquiry.routes.js";

const router = Router();

router.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    service: "ssgs-attendance-be",
    database: dbReady ? "connected" : "disconnected",
  });
});

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/history", activityRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/leaves", leaveRoutes);
router.use("/notifications", notificationRoutes);
router.use("/locations", locationRoutes);
router.use("/inquiries", inquiryRoutes);

export default router;
