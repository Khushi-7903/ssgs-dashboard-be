import { ROLES } from "../config/constants.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { hashPassword } from "../utils/crypto.js";

export const createEmployee = async ({
  name,
  username,
  email,
  password,
  designation = "",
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

  if (String(password).length < 6) {
    throw new ApiError(400, "Password must be at least 6 characters");
  }

  const existing = await User.findOne({
    $or: [{ username: cleanUsername }, { email: cleanEmail }],
  });

  if (existing) {
    throw new ApiError(
      409,
      "An account with this username or email already exists"
    );
  }

  const passwordHash = await hashPassword(password);
  const employee = await User.create({
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash,
    role: ROLES.EMPLOYEE,
    designation: String(designation || "").trim(),
    isActive: true,
  });

  return employee.toSafeJSON();
};

export const listAllUsers = async () => {
  const users = await User.find().sort({ role: 1, name: 1 });
  return users.map((u) => u.toSafeJSON());
};

export const updateUserById = async (
  id,
  { name, username, email, designation, password, isActive }
) => {
  const user = await User.findById(id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const cleanUsername = username !== undefined ? String(username).trim().toLowerCase() : user.username;
  const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : user.email;

  if (!cleanUsername || !cleanEmail) {
    throw new ApiError(400, "Username and email cannot be empty");
  }

  const duplicate = await User.findOne({
    _id: { $ne: id },
    $or: [{ username: cleanUsername }, { email: cleanEmail }],
  });

  if (duplicate) {
    throw new ApiError(409, "Username or email is already in use");
  }

  if (name !== undefined) user.name = String(name).trim();
  user.username = cleanUsername;
  user.email = cleanEmail;
  if (designation !== undefined) user.designation = String(designation).trim();
  if (typeof isActive === "boolean") user.isActive = isActive;

  if (password) {
    if (String(password).length < 6) {
      throw new ApiError(400, "Password must be at least 6 characters");
    }
    user.passwordHash = await hashPassword(password);
  }

  await user.save();
  return user.toSafeJSON();
};

export const deleteUserById = async (id, currentUserId) => {
  if (String(id) === String(currentUserId)) {
    throw new ApiError(400, "You cannot delete your own account");
  }

  const user = await User.findByIdAndDelete(id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return user.toSafeJSON();
};
