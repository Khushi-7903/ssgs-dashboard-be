import mongoose from "mongoose";

const addressDetailsSchema = new mongoose.Schema(
  {
    landmark: { type: String, default: "", trim: true },
    road: { type: String, default: "", trim: true },
    area: { type: String, default: "", trim: true },
    taluka: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    district: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    postalCode: { type: String, default: "", trim: true },
    country: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const locationPointSchema = new mongoose.Schema(
  {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracy: { type: Number, default: null }, // meters
    address: { type: String, default: "", trim: true },
    shortAddress: { type: String, default: "", trim: true },
    nearbyPlaces: { type: [String], default: [] },
    addressDetails: {
      type: addressDetailsSchema,
      default: () => ({}),
    },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dateKey: {
      type: String, // YYYY-MM-DD (IST)
      required: true,
    },
    inTimestamp: {
      type: Date,
      default: null,
    },
    inLocation: {
      type: locationPointSchema,
      default: () => ({}),
    },
    outTimestamp: {
      type: Date,
      default: null,
    },
    outLocation: {
      type: locationPointSchema,
      default: () => ({}),
    },
    workingSeconds: {
      type: Number,
      default: null,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
    },
    leaveType: {
      type: String,
      enum: ["PAID", "UNPAID", ""],
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

attendanceSchema.index({ userId: 1, dateKey: 1 }, { unique: true });

export const Attendance = mongoose.model("Attendance", attendanceSchema);
