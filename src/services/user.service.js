import { ROLES } from "../config/constants.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { hashPassword } from "../utils/crypto.js";
import { assertValidObjectId } from "../utils/validators.js";
import { disconnectUserSse } from "./sse.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/i;

const validateUserFields = ({ name, username, email }) => {
  if (!name) {
    throw new ApiError(400, "Name cannot be empty");
  }
  if (!USERNAME_REGEX.test(username)) {
    throw new ApiError(
      400,
      "Username must be 3-30 characters and contain only letters, numbers, dots, underscores, or hyphens"
    );
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new ApiError(400, "Invalid email format");
  }
};

const validatePassword = (password) => {
  if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    throw new ApiError(400, "Password must be between 8 and 72 characters");
  }
};

export const createEmployee = async ({
  name,
  username,
  email,
  password,
  designation = "",
  role = ROLES.EMPLOYEE,
}) => {
  const cleanName = String(name || "").trim();
  const cleanUsername = String(username || "").trim().toLowerCase();
  const cleanEmail = String(email || "").trim().toLowerCase();

  if (!cleanName || !cleanUsername || !cleanEmail || !password) {
    throw new ApiError(
      400,
      "Name, username, email, and password are required"
    );
  }

  validateUserFields({
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
  });
  validatePassword(password);

  const existing = await User.findOne({
    $or: [{ username: cleanUsername }, { email: cleanEmail }],
  });

  if (existing) {
    throw new ApiError(
      409,
      "An account with this username or email already exists"
    );
  }

  const parsedRole = Number(role);
  if (!Object.values(ROLES).includes(parsedRole)) {
    throw new ApiError(400, "Invalid role selected");
  }

  const passwordHash = await hashPassword(password);
  const employee = await User.create({
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash,
    role: parsedRole,
    designation: String(designation || "").trim(),
    isActive: true,
  });

  return employee.toSafeJSON();
};

export const listAllUsers = async ({ activeOnly = false } = {}) => {
  const filter = activeOnly ? { isActive: true } : {};
  const users = await User.find(filter).sort({ role: 1, name: 1 });
  return users.map((u) => u.toSafeJSON());
};

export const updateUserById = async (
  id,
  { name, username, email, designation, password, isActive, role },
  actorId = null
) => {
  assertValidObjectId(id, "user ID");

  if (actorId && String(id) === String(actorId) && isActive === false) {
    throw new ApiError(400, "You cannot deactivate your own account");
  }
  if (
    actorId &&
    String(id) === String(actorId) &&
    role !== undefined &&
    Number(role) !== ROLES.OWNER
  ) {
    throw new ApiError(400, "You cannot remove your own full access");
  }

  const user = await User.findById(id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const cleanName = name !== undefined ? String(name).trim() : user.name;
  const cleanUsername = username !== undefined ? String(username).trim().toLowerCase() : user.username;
  const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : user.email;

  validateUserFields({
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
  });

  const duplicate = await User.findOne({
    _id: { $ne: id },
    $or: [{ username: cleanUsername }, { email: cleanEmail }],
  });

  if (duplicate) {
    throw new ApiError(409, "Username or email is already in use");
  }

  user.name = cleanName;
  user.username = cleanUsername;
  user.email = cleanEmail;
  if (designation !== undefined) user.designation = String(designation).trim();
  if (role !== undefined) {
    const parsedRole = Number(role);
    if (!Object.values(ROLES).includes(parsedRole)) {
      throw new ApiError(400, "Invalid role selected");
    }
    if (user.role !== parsedRole) {
      user.role = parsedRole;
      shouldRevokeSessions = true;
    }
  }

  let shouldRevokeSessions = false;

  if (typeof isActive === "boolean") {
    user.isActive = isActive;
    if (isActive === false) {
      shouldRevokeSessions = true;
    }
  }

  if (password !== undefined && password !== null && password !== "") {
    validatePassword(password);
    user.passwordHash = await hashPassword(password);
    shouldRevokeSessions = true;
  }

  if (shouldRevokeSessions) {
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  }

  await user.save();

  if (shouldRevokeSessions) {
    disconnectUserSse(id);
  }

  return user.toSafeJSON();
};

export const deleteUserById = async (id, currentUserId) => {
  assertValidObjectId(id, "user ID");

  if (String(id) === String(currentUserId)) {
    throw new ApiError(400, "You cannot delete your own account");
  }

  const user = await User.findByIdAndDelete(id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  disconnectUserSse(id);
  return user.toSafeJSON();
};
