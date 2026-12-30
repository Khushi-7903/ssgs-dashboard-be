import { ROLES } from "../config/constants.js";
import { Attendance } from "../models/Attendance.js";
import { LiveLocation } from "../models/LiveLocation.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { hasValidCoords } from "../utils/geo.js";
import {
  assertActiveUser,
  assertValidObjectId,
  isValidCalendarDateKey,
} from "../utils/validators.js";
import { reverseGeocode, reverseGeocodeDetailed } from "./geocode.service.js";
import {
  formatAttendanceSummary,
  markMyLocationOffline,
  upsertMyLiveLocation,
} from "./location.service.js";
import { emitToRole, emitToUser } from "./sse.service.js";

const assertValidLiveCoords = (lat, lng, actionLabel) => {
  if (!hasValidCoords(lat, lng)) {
    throw new ApiError(
      400,
      `Live location is required to ${actionLabel}. Please turn ON location and try again.`
    );
  }
};

const toLocationPoint = (locPoint) => ({
  lat: locPoint.lat,
  lng: locPoint.lng,
  accuracy: locPoint.accuracy,
  address: locPoint.address,
  shortAddress: locPoint.shortAddress,
  nearbyPlaces: locPoint.nearbyPlaces,
  addressDetails: locPoint.addressDetails,
});

const resolveFullLocationPoint = async (userId, lat, lng, accuracy) => {
  let finalLat = lat;
  let finalLng = lng;
  let finalAccuracy = accuracy;

  // Fallback to recent LiveLocation (within 30 min) if browser GPS timed out during login/logout
  if (!hasValidCoords(finalLat, finalLng)) {
    const recentLive = await LiveLocation.findOne({ userId }).lean();
    if (
      recentLive &&
      recentLive.lat != null &&
      recentLive.lng != null &&
      recentLive.lastUpdatedAt &&
      Date.now() - new Date(recentLive.lastUpdatedAt).getTime() < 30 * 60 * 1000
    ) {
      return {
        lat: recentLive.lat,
        lng: recentLive.lng,
        accuracy: recentLive.accuracy ?? null,
        address: recentLive.address || "",
        shortAddress: recentLive.shortAddress || "",
        nearbyPlaces: recentLive.nearbyPlaces || [],
        addressDetails: recentLive.addressDetails || {},
        usedFallback: true,
      };
    }
    return {
      lat: null,
      lng: null,
      accuracy: null,
      address: "",
      shortAddress: "",
      nearbyPlaces: [],
      addressDetails: {},
      usedFallback: false,
    };
  }

  const detailed = await reverseGeocodeDetailed(finalLat, finalLng);
  const address =
    detailed?.formattedAddress || (await reverseGeocode(finalLat, finalLng));

  return {
    lat: Number(finalLat),
    lng: Number(finalLng),
    accuracy: finalAccuracy != null ? Math.round(Number(finalAccuracy)) : null,
    address,
    shortAddress: detailed?.shortAddress || "",
    nearbyPlaces: detailed?.nearbyPlaces || [],
    addressDetails: detailed?.addressDetails || {},
    usedFallback: false,
  };
};

const emitAttendanceUpdate = (userId, dateKey, recordDoc) => {
  const payload = {
    userId: String(userId),
    dateKey,
    attendance: formatAttendanceSummary(recordDoc),
  };
  emitToUser(userId, "attendance:updated", payload);
  emitToRole(ROLES.OWNER, "attendance:updated", payload);
};

const formatRecord = (doc) => ({
  id: doc._id,
  userId: doc.userId,
  dateKey: doc.dateKey,
  inTimestamp: doc.inTimestamp ? new Date(doc.inTimestamp).getTime() : null,
  outTimestamp: doc.outTimestamp ? new Date(doc.outTimestamp).getTime() : null,
  workingSeconds: doc.workingSeconds ?? null,
  reason: doc.reason || "",
  lat: doc.inLocation?.lat ?? null,
  lng: doc.inLocation?.lng ?? null,
  inAccuracy: doc.inLocation?.accuracy ?? null,
  location: doc.inLocation?.address || "",
  outLat: doc.outLocation?.lat ?? null,
  outLng: doc.outLocation?.lng ?? null,
  outAccuracy: doc.outLocation?.accuracy ?? null,
  outLocation: doc.outLocation?.address || "",
});

export const isLeaveRecord = (record) =>
  Boolean(
    record &&
      !record.inTimestamp &&
      !record.outTimestamp &&
      (record.leaveType || (record.reason && String(record.reason).trim()))
  );

export const punchIn = async ({
  userId,
  lat = null,
  lng = null,
  accuracy = null,
}) => {
  const now = new Date();
  const dateKey = getDateKey(now);

  const existing = await Attendance.findOne({ userId, dateKey });
  if (isLeaveRecord(existing)) {
    throw new ApiError(400, "Cannot log in on a leave day");
  }
  if (existing) {
    throw new ApiError(400, "Already logged in for today");
  }

  assertValidLiveCoords(lat, lng, "Log In");

  const locPoint = await resolveFullLocationPoint(userId, lat, lng, accuracy);
  const record = await Attendance.create({
    userId,
    dateKey,
    inTimestamp: now,
    inLocation: toLocationPoint(locPoint),
  });

  if (locPoint.lat != null && locPoint.lng != null && !locPoint.usedFallback) {
    await upsertMyLiveLocation({
      userId,
      lat: locPoint.lat,
      lng: locPoint.lng,
      accuracy: locPoint.accuracy,
      eventType: "LOGIN",
      preResolvedGeo: {
        formattedAddress: locPoint.address,
        shortAddress: locPoint.shortAddress,
        nearbyPlaces: locPoint.nearbyPlaces,
        addressDetails: locPoint.addressDetails,
      },
    }).catch(() => {});
  }
  emitAttendanceUpdate(userId, dateKey, record);

  return formatRecord(record);
};

export const punchOut = async ({
  userId,
  lat = null,
  lng = null,
  accuracy = null,
}) => {
  const now = new Date();
  const dateKey = getDateKey(now);

  let targetDateKey = dateKey;
  let record = await Attendance.findOne({ userId, dateKey });
  if (!record) {
    const yesterdayKey = getDateKey(
      new Date(now.getTime() - 24 * 60 * 60 * 1000)
    );
    const yRec = await Attendance.findOne({ userId, dateKey: yesterdayKey });
    if (
      yRec &&
      yRec.inTimestamp != null &&
      !yRec.outTimestamp &&
      !isLeaveRecord(yRec)
    ) {
      record = yRec;
      targetDateKey = yesterdayKey;
    } else {
      throw new ApiError(400, "Please log in first before logging out");
    }
  }
  if (isLeaveRecord(record)) {
    throw new ApiError(400, "Cannot log out on a leave day");
  }
  if (record.outTimestamp) {
    throw new ApiError(400, "Already logged out for today");
  }
  if (!record.inTimestamp) {
    throw new ApiError(400, "Please log in first before logging out");
  }

  assertValidLiveCoords(lat, lng, "Log Out");

  const locPoint = await resolveFullLocationPoint(userId, lat, lng, accuracy);
  const workingSeconds = Math.max(
    0,
    Math.floor((now.getTime() - new Date(record.inTimestamp).getTime()) / 1000)
  );

  record.outTimestamp = now;
  record.outLocation = toLocationPoint(locPoint);
  record.workingSeconds = workingSeconds;
  await record.save();

  if (locPoint.lat != null && locPoint.lng != null && !locPoint.usedFallback) {
    await upsertMyLiveLocation({
      userId,
      lat: locPoint.lat,
      lng: locPoint.lng,
      accuracy: locPoint.accuracy,
      eventType: "LOGOUT",
      preResolvedGeo: {
        formattedAddress: locPoint.address,
        shortAddress: locPoint.shortAddress,
        nearbyPlaces: locPoint.nearbyPlaces,
        addressDetails: locPoint.addressDetails,
      },
    }).catch(() => {});
  }
  await markMyLocationOffline(userId).catch(() => {});
  emitAttendanceUpdate(userId, targetDateKey, record);

  return formatRecord(record);
};

export const getTodayAttendanceRecord = async (userId) => {
  const dateKey = getDateKey(new Date());
  const doc = await Attendance.findOne({ userId, dateKey }).lean();
  return doc ? formatRecord(doc) : null;
};

/**
 * Automatically records portal login time & live location for today (both Admin & Employee).
 * Keeps the first login timestamp/location if already logged in today, or fills missing location.
 */
export const recordLoginAttendance = async ({
  userId,
  lat = null,
  lng = null,
  accuracy = null,
}) => {
  const locPoint = await resolveFullLocationPoint(userId, lat, lng, accuracy);
  assertValidLiveCoords(locPoint.lat, locPoint.lng, "Log In");
  const now = new Date();
  const dateKey = getDateKey(now);
  const hasCoords = locPoint.lat != null && locPoint.lng != null;

  let record = await Attendance.findOne({ userId, dateKey });
  if (isLeaveRecord(record)) {
    return formatRecord(record);
  }

  if (!record) {
    record = await Attendance.create({
      userId,
      dateKey,
      inTimestamp: now,
      inLocation: toLocationPoint(locPoint),
    });
  } else {
    let changed = false;
    if (!record.inTimestamp) {
      record.inTimestamp = now;
      changed = true;
    }
    if (hasCoords && record.inLocation?.lat == null) {
      record.inLocation = toLocationPoint(locPoint);
      changed = true;
    }
    if (changed) {
      await record.save();
    }
  }

  if (hasCoords && !locPoint.usedFallback) {
    await upsertMyLiveLocation({
      userId,
      lat: locPoint.lat,
      lng: locPoint.lng,
      accuracy: locPoint.accuracy,
    }).catch(() => {});
  }
  emitAttendanceUpdate(userId, dateKey, record);

  return formatRecord(record);
};

/**
 * Automatically records portal logout time, live location & working duration for today
 * (both Admin & Employee). Updates outTimestamp/outLocation on each logout.
 */
export const recordLogoutAttendance = async ({
  userId,
  lat = null,
  lng = null,
  accuracy = null,
}) => {
  const locPoint = await resolveFullLocationPoint(userId, lat, lng, accuracy);
  assertValidLiveCoords(locPoint.lat, locPoint.lng, "Log Out");
  const now = new Date();
  const dateKey = getDateKey(now);
  const hasCoords = locPoint.lat != null && locPoint.lng != null;

  const record = await Attendance.findOne({ userId, dateKey });
  if (isLeaveRecord(record)) {
    await markMyLocationOffline(userId).catch(() => {});
    return formatRecord(record);
  }

  if (!record || !record.inTimestamp) {
    await markMyLocationOffline(userId).catch(() => {});
    return null;
  }

  if (record.outTimestamp) {
    await markMyLocationOffline(userId).catch(() => {});
    return formatRecord(record);
  }

  const startMs = new Date(record.inTimestamp).getTime();
  record.outTimestamp = now;
  record.workingSeconds = Math.max(0, Math.floor((now.getTime() - startMs) / 1000));
  if (hasCoords || !record.outLocation?.address) {
    record.outLocation = toLocationPoint(locPoint);
  }
  await record.save();

  if (hasCoords && !locPoint.usedFallback) {
    await upsertMyLiveLocation({
      userId,
      lat: locPoint.lat,
      lng: locPoint.lng,
      accuracy: locPoint.accuracy,
      eventType: "LOGOUT",
      preResolvedGeo: {
        formattedAddress: locPoint.address,
        shortAddress: locPoint.shortAddress,
        nearbyPlaces: locPoint.nearbyPlaces,
        addressDetails: locPoint.addressDetails,
      },
    }).catch(() => {});
  }
  await markMyLocationOffline(userId).catch(() => {});
  emitAttendanceUpdate(userId, dateKey, record);

  return formatRecord(record);
};

export const getMonthlyAttendance = async ({ userId, year, month }) => {
  assertValidObjectId(userId, "userId");
  const userExists = await User.exists({ _id: userId });
  if (!userExists) {
    throw new ApiError(404, "User not found");
  }

  const [istY, istM] = getDateKey(new Date()).split("-").map(Number);
  const y =
    year !== undefined && year !== "" && year !== null ? Number(year) : istY;
  const mNum =
    month !== undefined && month !== "" && month !== null ? Number(month) : istM;

  if (!Number.isInteger(y) || y < 2020 || y > 2100) {
    throw new ApiError(400, "Valid year (2020-2100) is required");
  }
  if (!Number.isInteger(mNum) || mNum < 1 || mNum > 12) {
    throw new ApiError(400, "Valid month (1-12) is required");
  }

  const m = String(mNum).padStart(2, "0");
  const prefix = `^${y}-${m}-`;

  const docs = await Attendance.find({
    userId,
    dateKey: { $regex: prefix },
  })
    .sort({ dateKey: 1 })
    .lean();

  return docs.map(formatRecord);
};

const toIstHHmm = (dateVal) => {
  if (!dateVal) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(dateVal));
};

const parseIstDateTime = (dateKey, timeStr) => {
  if (!dateKey || !timeStr) return null;
  const iso = `${dateKey}T${timeStr}:00+05:30`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const upsertAttendanceEntry = async ({
  userId,
  dateKey,
  inTime = "",
  outTime = "",
}) => {
  assertValidObjectId(userId, "userId");
  await assertActiveUser(userId);

  if (!isValidCalendarDateKey(String(dateKey || ""))) {
    throw new ApiError(400, "Valid dateKey (YYYY-MM-DD) is required");
  }
  if (String(dateKey) > getDateKey()) {
    throw new ApiError(400, "Cannot edit attendance for future dates");
  }

  let record = await Attendance.findOne({ userId, dateKey });
  if (isLeaveRecord(record)) {
    throw new ApiError(400, "Cannot edit attendance on a leave day");
  }

  const cleanIn = String(inTime || "").trim();
  const cleanOut = String(outTime || "").trim();
  if (!cleanIn && !cleanOut) {
    throw new ApiError(400, "Please provide at least Log In or Log Out time");
  }

  const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (cleanIn && !hhmmRegex.test(cleanIn)) {
    throw new ApiError(400, "Invalid Log In time format (expected HH:mm)");
  }
  if (cleanOut && !hhmmRegex.test(cleanOut)) {
    throw new ApiError(400, "Invalid Log Out time format (expected HH:mm)");
  }

  let parsedIn = null;
  if (cleanIn) {
    parsedIn =
      record?.inTimestamp && toIstHHmm(record.inTimestamp) === cleanIn
        ? new Date(record.inTimestamp)
        : parseIstDateTime(dateKey, cleanIn);
    if (!parsedIn) {
      throw new ApiError(400, "Invalid Log In time format");
    }
  }

  let parsedOut = null;
  if (cleanOut) {
    parsedOut =
      record?.outTimestamp && toIstHHmm(record.outTimestamp) === cleanOut
        ? new Date(record.outTimestamp)
        : parseIstDateTime(dateKey, cleanOut);
    if (!parsedOut) {
      throw new ApiError(400, "Invalid Log Out time format");
    }
  }

  const finalIn = parsedIn || record?.inTimestamp || null;
  const finalOut = parsedOut || record?.outTimestamp || null;

  if (finalIn && finalOut && finalOut.getTime() <= finalIn.getTime()) {
    throw new ApiError(400, "Log Out time must be after Log In time");
  }

  const workingSeconds =
    finalIn && finalOut
      ? Math.max(0, Math.floor((finalOut.getTime() - finalIn.getTime()) / 1000))
      : null;

  if (!record) {
    record = await Attendance.create({
      userId,
      dateKey,
      inTimestamp: finalIn,
      outTimestamp: finalOut,
      workingSeconds,
    });
  } else {
    record.inTimestamp = finalIn;
    record.outTimestamp = finalOut;
    record.workingSeconds = workingSeconds;
    await record.save();
  }

  return formatRecord(record);
};

export const applyLeaveReasonToAttendance = async ({
  userId,
  dateKey,
  reason = "",
  leaveType = "PAID",
}) => {
  if (!dateKey) {
    throw new ApiError(400, "dateKey is required");
  }
  const cleanReason = String(reason || "").trim();
  const cleanLeaveType =
    String(leaveType || "PAID").toUpperCase() === "UNPAID" ? "UNPAID" : "PAID";
  const record = await Attendance.findOneAndUpdate(
    { userId, dateKey },
    { $set: { reason: cleanReason, leaveType: cleanLeaveType } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return formatRecord(record);
};
