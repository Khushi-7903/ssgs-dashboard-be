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

const liveLocationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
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
    isTracking: { type: Boolean, default: true },
    lastUpdatedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

export const LiveLocation = mongoose.model("LiveLocation", liveLocationSchema);
