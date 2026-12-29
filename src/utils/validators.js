import mongoose from "mongoose";
import { User } from "../models/User.js";
import { ApiError } from "./ApiError.js";

export const isValidObjectId = (id) =>
  mongoose.Types.ObjectId.isValid(id) && /^[a-fA-F0-9]{24}$/.test(String(id));

export const assertValidObjectId = (id, label = "ID") => {
  if (!isValidObjectId(id)) {
    throw new ApiError(400, `Invalid ${label} format`);
  }
};

export const isValidCalendarDateKey = (dateKey) => {
  if (typeof dateKey !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

export const assertActiveUser = async (userId) => {
  assertValidObjectId(userId, "user ID");
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new ApiError(404, "User not found or inactive");
  }
  return user;
};
