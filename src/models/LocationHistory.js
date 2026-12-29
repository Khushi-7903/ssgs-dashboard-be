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

const locationHistorySchema = new mongoose.Schema(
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
    eventType: {
      type: String,
      enum: ["LOGIN", "UPDATE", "LOGOUT"],
      default: "LOGIN",
    },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    accuracy: { type: Number, default: null },
    address: { type: String, default: "", trim: true },
    shortAddress: { type: String, default: "", trim: true },
    nearbyPlaces: { type: [String], default: [] },
    addressDetails: {
      type: addressDetailsSchema,
      default: () => ({}),
    },
    recordedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

locationHistorySchema.index({ userId: 1, dateKey: 1, recordedAt: -1 });
locationHistorySchema.index({ dateKey: 1 });

export const LocationHistory = mongoose.model(
  "LocationHistory",
  locationHistorySchema
);
