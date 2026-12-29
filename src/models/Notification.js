import mongoose from "mongoose";
import { APPROVAL_STATUS, NOTIFICATION_TYPES } from "../config/constants.js";

const notificationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    requesterName: {
      type: String,
      required: true,
      trim: true,
    },
    requesterUsername: {
      type: String,
      required: true,
      trim: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    targetUserName: {
      type: String,
      default: "",
      trim: true,
    },
    targetUserUsername: {
      type: String,
      default: "",
      trim: true,
    },
    dateKey: {
      type: String,
      required: true,
    },
    payload: {
      oldInTime: { type: String, default: "" },
      oldOutTime: { type: String, default: "" },
      inTime: { type: String, default: "" },
      outTime: { type: String, default: "" },
      reason: { type: String, default: "", trim: true },
      leaveType: {
        type: String,
        enum: ["PAID", "UNPAID", ""],
        default: "",
      },
    },
    status: {
      type: String,
      enum: Object.values(APPROVAL_STATUS),
      default: APPROVAL_STATUS.PENDING,
    },
    reviewedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedByName: {
      type: String,
      default: "",
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    employeeSeenAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ status: 1, createdAt: -1 });
notificationSchema.index({ targetUserId: 1, status: 1, reviewedAt: -1 });

export const Notification = mongoose.model("Notification", notificationSchema);
