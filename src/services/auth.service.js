import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { comparePassword, signToken } from "../utils/crypto.js";

/**
 * Authenticates a user using either username or email + password.
 */
export const authenticateUser = async ({ identifier, password }) => {
  const normalized = String(identifier || "").trim().toLowerCase();
  if (!normalized || typeof password !== "string" || !password) {
    throw new ApiError(400, "Username/Email and password are required");
  }

  const user = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select("+passwordHash");

  if (!user || !user.isActive) {
    throw new ApiError(401, "Invalid credentials");
  }

  const isMatch = await comparePassword(password, user.passwordHash);
  if (!isMatch) {
    throw new ApiError(401, "Invalid credentials");
  }

  const token = signToken({
    sub: user._id.toString(),
    role: user.role,
    tv: user.tokenVersion ?? 0,
  });

  return {
    token,
    user: user.toSafeJSON(),
  };
};

export const findUserById = async (userId, expectedTokenVersion = null) => {
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new ApiError(401, "User not found or inactive");
  }
  if (
    expectedTokenVersion !== null &&
    (user.tokenVersion ?? 0) !== expectedTokenVersion
  ) {
    throw new ApiError(401, "Session expired. Please log in again.");
  }
  return user.toSafeJSON();
};
