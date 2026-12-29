import mongoose from "mongoose";

export const INQUIRY_STATUSES = {
  INQUIRY: "INQUIRY",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
};

const inquiryNoteSchema = new mongoose.Schema(
  {
    noteDate: { type: String, required: true, trim: true }, // YYYY-MM-DD
    noteTime: { type: String, default: "", trim: true }, // HH:mm
    description: { type: String, required: true, trim: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

const inquirySchema = new mongoose.Schema(
  {
    inquiryDate: {
      type: String, // YYYY-MM-DD
      required: true,
      trim: true,
    },
    inquiryTime: {
      type: String, // HH:mm
      default: "",
      trim: true,
    },
    monthKey: {
      type: String, // YYYY-MM
      required: true,
      trim: true,
    },
    projectName: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: String,
      default: "",
      trim: true,
    },
    email: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    contact: {
      type: String,
      default: "",
      trim: true,
    },
    information: {
      type: String,
      default: "",
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: Object.values(INQUIRY_STATUSES),
      default: INQUIRY_STATUSES.INQUIRY,
      required: true,
    },
    startedDate: {
      type: String, // YYYY-MM-DD
      default: "",
      trim: true,
    },
    startedTime: {
      type: String, // HH:mm
      default: "",
      trim: true,
    },
    completedDate: {
      type: String, // YYYY-MM-DD
      default: "",
      trim: true,
    },
    completedTime: {
      type: String, // HH:mm
      default: "",
      trim: true,
    },
    notes: {
      type: [inquiryNoteSchema],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

inquirySchema.index({ monthKey: 1, status: 1, inquiryDate: -1 });
inquirySchema.index({ createdAt: -1 });

export const Inquiry = mongoose.model("Inquiry", inquirySchema);
