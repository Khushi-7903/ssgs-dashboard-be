import { ROLES } from "../config/constants.js";
import { LiveLocation } from "../models/LiveLocation.js";
import { LocationHistory } from "../models/LocationHistory.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { reverseGeocodeDetailed } from "./geocode.service.js";
import { emitToRole } from "./sse.service.js";

const RE_GEOCODE_DISTANCE_METERS = 15;
const HISTORY_MIN_DISTANCE_METERS = 30;
const HISTORY_MIN_INTERVAL_MS = 5 * 60 * 1000;

const toRadians = (deg) => (deg * Math.PI) / 180;

const haversineMeters = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatHistoryPoint = (h) => ({
  id: String(h._id),
  lat: h.lat,
  lng: h.lng,
  accuracy: h.accuracy ?? null,
  address: h.address || "",
  shortAddress: h.shortAddress || "",
  nearbyPlaces: h.nearbyPlaces || [],
  addressDetails: h.addressDetails || {},
  recordedAt: h.recordedAt,
});

const formatLocationRecord = (doc, userDoc = null, history = []) => {
  const u = userDoc || doc?.userId;
  const userObj =
    u && typeof u === "object" && u._id
      ? {
          id: String(u._id),
          name: u.name,
          username: u.username,
          email: u.email,
          role: u.role,
          designation: u.designation || "",
        }
      : null;

  return {
    userId: userObj ? userObj.id : String(doc?.userId || ""),
    user: userObj,
    lat: doc?.lat ?? null,
    lng: doc?.lng ?? null,
    accuracy: doc?.accuracy ?? null,
    address: doc?.address || "",
    shortAddress: doc?.shortAddress || "",
    nearbyPlaces: doc?.nearbyPlaces || [],
    addressDetails: doc?.addressDetails || {},
    isTracking: Boolean(doc?.isTracking),
    lastUpdatedAt: doc?.lastUpdatedAt || doc?.recordedAt || null,
    history,
  };
};

export const upsertMyLiveLocation = async ({ userId, lat, lng, accuracy }) => {
  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  const parsedAccuracy = accuracy != null ? Number(accuracy) : null;

  if (
    !Number.isFinite(parsedLat) ||
    !Number.isFinite(parsedLng) ||
    parsedLat < -90 ||
    parsedLat > 90 ||
    parsedLng < -180 ||
    parsedLng > 180
  ) {
    throw new ApiError(400, "Valid latitude and longitude are required");
  }

  const existing = await LiveLocation.findOne({ userId }).lean();
  let geo = null;

  if (
    existing &&
    existing.address &&
    existing.nearbyPlaces?.length > 0 &&
    existing.lat != null &&
    existing.lng != null &&
    haversineMeters(existing.lat, existing.lng, parsedLat, parsedLng) <
      RE_GEOCODE_DISTANCE_METERS
  ) {
    geo = {
      formattedAddress: existing.address,
      shortAddress: existing.shortAddress || existing.address,
      nearbyPlaces: existing.nearbyPlaces || [],
      addressDetails: existing.addressDetails || {},
    };
  } else {
    geo = await reverseGeocodeDetailed(parsedLat, parsedLng);
  }

  const now = new Date();
  const cleanAccuracy = Number.isFinite(parsedAccuracy)
    ? Math.round(parsedAccuracy)
    : null;

  const updated = await LiveLocation.findOneAndUpdate(
    { userId },
    {
      $set: {
        lat: parsedLat,
        lng: parsedLng,
        accuracy: cleanAccuracy,
        address: geo.formattedAddress || "",
        shortAddress: geo.shortAddress || "",
        nearbyPlaces: geo.nearbyPlaces || [],
        addressDetails: geo.addressDetails || {},
        isTracking: true,
        lastUpdatedAt: now,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).populate("userId", "name username email role designation");

  // Record date-wise history checkpoint if moved >= 30m or >= 5 min elapsed
  const dateKey = getDateKey(now);
  const lastHistory = await LocationHistory.findOne({ userId, dateKey })
    .sort({ recordedAt: -1 })
    .lean();

  const shouldLogHistory =
    !lastHistory ||
    now.getTime() - new Date(lastHistory.recordedAt).getTime() >=
      HISTORY_MIN_INTERVAL_MS ||
    haversineMeters(lastHistory.lat, lastHistory.lng, parsedLat, parsedLng) >=
      HISTORY_MIN_DISTANCE_METERS;

  let latestPoint = lastHistory ? formatHistoryPoint(lastHistory) : null;
  if (shouldLogHistory) {
    const createdHistory = await LocationHistory.create({
      userId,
      dateKey,
      lat: parsedLat,
      lng: parsedLng,
      accuracy: cleanAccuracy,
      address: geo.formattedAddress || "",
      shortAddress: geo.shortAddress || "",
      nearbyPlaces: geo.nearbyPlaces || [],
      addressDetails: geo.addressDetails || {},
      recordedAt: now,
    });
    latestPoint = formatHistoryPoint(createdHistory);
  }

  const formatted = formatLocationRecord(
    updated,
    null,
    latestPoint ? [latestPoint] : []
  );
  emitToRole(ROLES.OWNER, "location:updated", {
    ...formatted,
    dateKey,
    latestPoint,
  });
  return formatted;
};

export const markMyLocationOffline = async (userId) => {
  const updated = await LiveLocation.findOneAndUpdate(
    { userId },
    { $set: { isTracking: false } },
    { new: true }
  ).populate("userId", "name username email role designation");

  if (!updated) return null;

  const formatted = formatLocationRecord(updated);
  emitToRole(ROLES.OWNER, "location:updated", formatted);
  return formatted;
};

export const getMyLiveLocation = async (userId) => {
  const doc = await LiveLocation.findOne({ userId }).populate(
    "userId",
    "name username email role designation"
  );
  if (!doc) return null;
  return formatLocationRecord(doc);
};

export const getTeamLiveLocations = async ({ date } = {}) => {
  const todayKey = getDateKey();
  const dateKey =
    typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())
      ? date.trim()
      : todayKey;
  const isToday = dateKey === todayKey;

  const [users, historyDocs, liveDocs] = await Promise.all([
    User.find({ isActive: true })
      .select("name username email role designation")
      .sort({ role: 1, name: 1 })
      .lean(),
    LocationHistory.find({ dateKey }).sort({ recordedAt: -1 }).lean(),
    isToday ? LiveLocation.find({}).lean() : Promise.resolve([]),
  ]);

  const historyByUser = new Map();
  for (const h of historyDocs) {
    const uid = String(h.userId);
    if (!historyByUser.has(uid)) historyByUser.set(uid, []);
    historyByUser.get(uid).push(formatHistoryPoint(h));
  }

  const liveByUser = new Map(liveDocs.map((l) => [String(l.userId), l]));

  const locations = users.map((u) => {
    const uid = String(u._id);
    const history = historyByUser.get(uid) || [];

    if (isToday) {
      const live = liveByUser.get(uid);
      if (live) {
        return formatLocationRecord(live, u, history);
      }
      if (history.length > 0) {
        return formatLocationRecord(history[0], u, history);
      }
      return formatLocationRecord(null, u, []);
    }

    // Past date: show latest checkpoint recorded on that date
    const latestOnDate = history[0] || null;
    return formatLocationRecord(latestOnDate, u, history);
  });

  return { dateKey, isToday, locations };
};
