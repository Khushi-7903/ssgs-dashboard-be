import { COOKIE_NAMES } from "../config/constants.js";
import { ApiError } from "../utils/ApiError.js";
import { verifyToken } from "../utils/crypto.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { findUserById } from "../services/auth.service.js";

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const bearerHeader = req.headers.authorization;
  const bearerToken = bearerHeader?.startsWith("Bearer ")
    ? bearerHeader.slice(7)
    : null;
  const isSseStream =
    req.method === "GET" && req.originalUrl?.includes("/notifications/stream");
  const queryToken =
    isSseStream && typeof req.query?.token === "string"
      ? req.query.token.trim()
      : null;
  const token =
    req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN] || bearerToken || queryToken;

  if (!token) {
    throw new ApiError(401, "Authentication required");
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    throw new ApiError(401, "Invalid or expired session");
  }

  if (typeof decoded.tv !== "number") {
    throw new ApiError(401, "Invalid or expired session");
  }

  req.user = await findUserById(decoded.sub, decoded.tv);
  next();
});
