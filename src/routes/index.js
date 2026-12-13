import { Router } from "express";
import mongoose from "mongoose";
import authRoutes from "./auth.routes.js";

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

export default router;
