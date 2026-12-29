import mongoose from "mongoose";
import { DEFAULT_TOTAL_LEAVES } from "../config/constants.js";

const leaveBalanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    year: {
      type: Number,
      required: true,
    },
    totalLeaves: {
      type: Number,
      required: true,
      min: 0,
      default: DEFAULT_TOTAL_LEAVES,
    },
    usedLeaves: {
      type: Number,
      default: 0,
      min: 0,
    },
    unpaidLeaves: {
      type: Number,
      default: 0,
      min: 0,
    },
    isConfigured: {
      type: Boolean,
      default: true,
    },
    updatedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    updatedByName: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

leaveBalanceSchema.index({ userId: 1, year: 1 }, { unique: true });
leaveBalanceSchema.index({ year: 1 });

export const LeaveBalance = mongoose.model("LeaveBalance", leaveBalanceSchema);
