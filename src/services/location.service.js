import { ROLES } from "../config/constants.js";
import { Attendance } from "../models/Attendance.js";
import { LiveLocation } from "../models/LiveLocation.js";
import { LocationHistory } from "../models/LocationHistory.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { hasValidCoords, haversineMeters } from "../utils/geo.js";
import { isValidCalendarDateKey } from "../utils/validators.js";
import { reverseGeocodeDetailed } from "./geocode.service.js";
import { emitToRole } from "./sse.service.js";

const RE_GEOCODE_DISTANCE_METERS = 15;
const HISTORY_MIN_DISTANCE_METERS = 30;
const HISTORY_MIN_INTERVAL_MS = 5 * 60 * 1000;

const formatHistoryPoint = (h) => ({
  id: String(h._id),
  eventType: h.eventType || "LOGIN",
  lat: h.lat,
  lng: h.lng,
  accuracy: h.accuracy ?? null,
  address: h.address || "",
  shortAddress: h.shortAddress || "",
  addressDetails: h.addressDetails || {},
  recordedAt: h.recordedAt,
});

export const formatAttendanceSummary = (att) => {
  if (!att) return null;
  return {
    inTimestamp: att.inTimestamp ? new Date(att.inTimestamp).getTime() : null,
    outTimestamp: att.outTimestamp ? new Date(att.outTimestamp).getTime() : null,
    workingSeconds: att.workingSeconds ?? null,
    inLocation: att.inLocation
      ? {
          lat: att.inLocation.lat ?? null,
          lng: att.inLocation.lng ?? null,
          accuracy: att.inLocation.accuracy ?? null,
          address: att.inLocation.address || "",
          shortAddress: att.inLocation.shortAddress || "",
          nearbyPlaces: att.inLocation.nearbyPlaces || [],
          addressDetails: att.inLocation.addressDetails || {},
        }
      : null,
    outLocation: att.outLocation
      ? {
          lat: att.outLocation.lat ?? null,
          lng: att.outLocation.lng ?? null,
          accuracy: att.outLocation.accuracy ?? null,
          address: att.outLocation.address || "",
          shortAddress: att.outLocation.shortAddress || "",
          nearbyPlaces: att.outLocation.nearbyPlaces || [],
          addressDetails: att.outLocation.addressDetails || {},
        }
      : null,
  };
};

const formatLocationRecord = (
  doc,
  userDoc = null,
  history = [],
  attendanceDoc = undefined
) => {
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

  const base = {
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

  if (attendanceDoc !== undefined) {
    base.attendance = formatAttendanceSummary(attendanceDoc);
  }

  return base;
};

export const upsertMyLiveLocation = async ({
  userId,
  lat,
  lng,
  accuracy,
  eventType = "LOGIN",
  preResolvedGeo = null,
}) => {
  if (!hasValidCoords(lat, lng)) {
    throw new ApiError(400, "Valid latitude and longitude are required");
  }

  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  const parsedAccuracy =
    accuracy != null && accuracy !== "" ? Number(accuracy) : null;

  const upperEvent = String(eventType || "LOGIN").toUpperCase();
  const normalizedEvent =
    upperEvent === "LOGOUT"
      ? "LOGOUT"
      : upperEvent === "UPDATE"
      ? "UPDATE"
      : "LOGIN";

  const now = new Date();
  const dateKey = getDateKey(now);

  // Only track live updates while logged in for attendance (after Log In and before Log Out)
  if (normalizedEvent === "UPDATE") {
    const todayAtt = await Attendance.findOne({ userId, dateKey })
      .select("inTimestamp outTimestamp")
      .lean();
    if (!todayAtt?.inTimestamp || todayAtt?.outTimestamp) {
      return null;
    }
  }

  let geo = preResolvedGeo;
  if (!geo) {
    const existing = await LiveLocation.findOne({ userId }).lean();
    if (
      existing &&
      existing.address &&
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
  }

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
        isTracking: normalizedEvent !== "LOGOUT",
        lastUpdatedAt: now,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).populate("userId", "name username email role designation");

  // Record LOGIN, periodic UPDATE (every 5m or 30m move), and LOGOUT checkpoints
  let createdHistory = null;

  if (normalizedEvent === "UPDATE") {
    const latestForDay = await LocationHistory.findOne({ userId, dateKey })
      .sort({ recordedAt: -1 })
      .lean();

    if (!latestForDay) {
      createdHistory = await LocationHistory.create({
        userId,
        dateKey,
        eventType: "LOGIN",
        lat: parsedLat,
        lng: parsedLng,
        accuracy: cleanAccuracy,
        address: geo.formattedAddress || "",
        shortAddress: geo.shortAddress || "",
        nearbyPlaces: geo.nearbyPlaces || [],
        addressDetails: geo.addressDetails || {},
        recordedAt: now,
      });
    } else {
      const elapsedMs = now.getTime() - new Date(latestForDay.recordedAt).getTime();
      const movedMeters = haversineMeters(
        latestForDay.lat,
        latestForDay.lng,
        parsedLat,
        parsedLng
      );
      if (
        elapsedMs >= HISTORY_MIN_INTERVAL_MS ||
        movedMeters >= HISTORY_MIN_DISTANCE_METERS
      ) {
        createdHistory = await LocationHistory.create({
          userId,
          dateKey,
          eventType: "UPDATE",
          lat: parsedLat,
          lng: parsedLng,
          accuracy: cleanAccuracy,
          address: geo.formattedAddress || "",
          shortAddress: geo.shortAddress || "",
          nearbyPlaces: geo.nearbyPlaces || [],
          addressDetails: geo.addressDetails || {},
          recordedAt: now,
        });
      }
    }
  } else {
    createdHistory = await LocationHistory.findOneAndUpdate(
      { userId, dateKey, eventType: normalizedEvent },
      {
        $set: {
          lat: parsedLat,
          lng: parsedLng,
          accuracy: cleanAccuracy,
          address: geo.formattedAddress || "",
          shortAddress: geo.shortAddress || "",
          nearbyPlaces: geo.nearbyPlaces || [],
          addressDetails: geo.addressDetails || {},
          recordedAt: now,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }
  const latestPoint = createdHistory ? formatHistoryPoint(createdHistory) : null;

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

export const getMyLiveLocation = async (userId, { date } = {}) => {
  const todayKey = getDateKey();
  let dateKey = todayKey;
  if (date !== undefined && date !== null && String(date).trim() !== "") {
    const trimmedDate = String(date).trim();
    if (!isValidCalendarDateKey(trimmedDate)) {
      throw new ApiError(400, "Valid date (YYYY-MM-DD) is required");
    }
    dateKey = trimmedDate;
  }
  const isToday = dateKey === todayKey;

  const [userDoc, historyDocs, attendanceDoc, liveDoc] = await Promise.all([
    User.findById(userId).select("name username email role designation").lean(),
    LocationHistory.find({ userId, dateKey }).sort({ recordedAt: -1 }).lean(),
    Attendance.findOne({ userId, dateKey }).lean(),
    isToday ? LiveLocation.findOne({ userId }).lean() : Promise.resolve(null),
  ]);

  if (!userDoc) return { dateKey, isToday, location: null };

  const history = historyDocs.map(formatHistoryPoint);
  let location = null;

  if (isToday) {
    if (liveDoc) {
      location = formatLocationRecord(liveDoc, userDoc, history, attendanceDoc);
    } else if (history.length > 0) {
      location = formatLocationRecord(history[0], userDoc, history, attendanceDoc);
    } else {
      location = formatLocationRecord(null, userDoc, [], attendanceDoc);
    }
  } else {
    const latestOnDate = history[0] || null;
    location = formatLocationRecord(latestOnDate, userDoc, history, attendanceDoc);
  }

  return { dateKey, isToday, location };
};

export const getTeamLiveLocations = async ({ date } = {}) => {
  const todayKey = getDateKey();
  let dateKey = todayKey;
  if (date !== undefined && date !== null && String(date).trim() !== "") {
    const trimmedDate = String(date).trim();
    if (!isValidCalendarDateKey(trimmedDate)) {
      throw new ApiError(400, "Valid date (YYYY-MM-DD) is required");
    }
    dateKey = trimmedDate;
  }
  const isToday = dateKey === todayKey;

  const [users, historyDocs, attendanceDocs, liveDocs] = await Promise.all([
    User.find({ isActive: true })
      .select("name username email role designation")
      .sort({ role: 1, name: 1 })
      .lean(),
    LocationHistory.find({ dateKey }).sort({ recordedAt: -1 }).lean(),
    Attendance.find({ dateKey }).lean(),
    isToday ? LiveLocation.find({}).lean() : Promise.resolve([]),
  ]);

  const historyByUser = new Map();
  for (const h of historyDocs) {
    const uid = String(h.userId);
    if (!historyByUser.has(uid)) historyByUser.set(uid, []);
    historyByUser.get(uid).push(formatHistoryPoint(h));
  }

  const attendanceByUser = new Map(
    attendanceDocs.map((a) => [String(a.userId), a])
  );
  const liveByUser = new Map(liveDocs.map((l) => [String(l.userId), l]));

  const locations = users.map((u) => {
    const uid = String(u._id);
    const history = historyByUser.get(uid) || [];
    const attendance = attendanceByUser.get(uid) || null;

    if (isToday) {
      const live = liveByUser.get(uid);
      if (live) {
        return formatLocationRecord(live, u, history, attendance);
      }
      if (history.length > 0) {
        return formatLocationRecord(history[0], u, history, attendance);
      }
      return formatLocationRecord(null, u, [], attendance);
    }

    // Past date: show latest checkpoint recorded on that date
    const latestOnDate = history[0] || null;
    return formatLocationRecord(latestOnDate, u, history, attendance);
  });

  return { dateKey, isToday, locations };
};
