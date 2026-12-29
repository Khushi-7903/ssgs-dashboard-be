import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { COOKIE_NAMES } from "./config/constants.js";
import { ApiError } from "./utils/ApiError.js";
import apiRouter from "./routes/index.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = String(env.clientUrl || "")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const isLocalDevOrigin = (origin) =>
  env.nodeEnv === "development" &&
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

const extractOrigin = (req) => {
  const originHeader = req.headers.origin;
  if (originHeader) return originHeader.replace(/\/+$/, "");
  const referer = req.headers.referer;
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
};

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const csrfProtection = (req, _res, next) => {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }
  if (!req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN]) {
    return next();
  }
  const requestOrigin = extractOrigin(req);
  if (
    requestOrigin &&
    (allowedOrigins.includes(requestOrigin) || isLocalDevOrigin(requestOrigin))
  ) {
    return next();
  }
  return next(new ApiError(403, "CSRF check failed: invalid origin"));
};

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === "/notifications/stream",
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts, please try again later.",
  },
});

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || isLocalDevOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, `Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

if (env.nodeEnv === "development") {
  app.use(morgan("dev"));
}

app.use("/api/v1/auth/login", loginLimiter);
app.use("/api/v1", apiLimiter, csrfProtection, apiRouter);

app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    service: "ssgs-attendance-be",
    database: dbReady ? "connected" : "disconnected",
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
