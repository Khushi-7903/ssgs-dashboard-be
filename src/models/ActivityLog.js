import mongoose from "mongoose";
import { AUDIT_ACTIONS } from "../config/constants.js";

const activityLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    actorUsername: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      enum: Object.values(AUDIT_ACTIONS),
      required: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    entityId: {
      type: String,
      default: "",
    },
    entityName: {
      type: String,
      default: "",
      trim: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
    },
    changes: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

activityLogSchema.index({ createdAt: -1 });

export const ActivityLog = mongoose.model("ActivityLog", activityLogSchema);
