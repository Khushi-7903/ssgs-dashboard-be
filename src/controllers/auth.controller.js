import { COOKIE_NAMES } from "../config/constants.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { verifyToken } from "../utils/crypto.js";
import { authenticateUser } from "../services/auth.service.js";

const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.nodeEnv === "production",
  sameSite: env.nodeEnv === "production" ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const getClearCookieOptions = () => ({
  httpOnly: true,
  secure: env.nodeEnv === "production",
  sameSite: env.nodeEnv === "production" ? "none" : "lax",
});

export const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body || {};
  const { token, user } = await authenticateUser({ identifier, password });

  res.cookie(COOKIE_NAMES.ACCESS_TOKEN, token, getCookieOptions());
  return sendSuccess(res, 200, "Login successful", { user, token });
});

export const logout = asyncHandler(async (req, res) => {
  const bearerHeader = req.headers.authorization;
  const bearerToken = bearerHeader?.startsWith("Bearer ")
    ? bearerHeader.slice(7)
    : null;
  const token = req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN] || bearerToken;

  if (token) {
    try {
      const decoded = verifyToken(token);
      await User.findByIdAndUpdate(decoded.sub, { $inc: { tokenVersion: 1 } });
    } catch {
      // Ignore invalid or expired token during logout
    }
  }

  res.clearCookie(COOKIE_NAMES.ACCESS_TOKEN, getClearCookieOptions());
  return sendSuccess(res, 200, "Logged out successfully");
});

export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, 200, "Authenticated user", { user: req.user });
});
