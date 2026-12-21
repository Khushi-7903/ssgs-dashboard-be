import { Attendance } from "../models/Attendance.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { reverseGeocode } from "./geocode.service.js";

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

export const punchIn = async ({
  userId,
  lat = null,
  lng = null,
  accuracy = null,
}) => {
  const now = new Date();
  const dateKey = getDateKey(now);

  const existing = await Attendance.findOne({ userId, dateKey });
  if (existing) {
    throw new ApiError(400, "Already logged in for today");
  }

  const address = await reverseGeocode(lat, lng);
  const record = await Attendance.create({
    userId,
    dateKey,
    inTimestamp: now,
    inLocation: {
      lat,
      lng,
      accuracy: accuracy != null ? Math.round(Number(accuracy)) : null,
      address,
    },
  });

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

  const record = await Attendance.findOne({ userId, dateKey });
  if (!record) {
    throw new ApiError(400, "Please log in first before logging out");
  }
  if (record.outTimestamp) {
    throw new ApiError(400, "Already logged out for today");
  }

  const address = await reverseGeocode(lat, lng);
  const workingSeconds = Math.max(
    0,
    Math.floor((now.getTime() - new Date(record.inTimestamp).getTime()) / 1000)
  );

  record.outTimestamp = now;
  record.outLocation = {
    lat,
    lng,
    accuracy: accuracy != null ? Math.round(Number(accuracy)) : null,
    address,
  };
  record.workingSeconds = workingSeconds;
  await record.save();

  return formatRecord(record);
};

export const getMonthlyAttendance = async ({ userId, year, month }) => {
  const y = Number(year) || new Date().getFullYear();
  const m = String(Number(month) || new Date().getMonth() + 1).padStart(2, "0");
  const prefix = `^${y}-${m}-`;

  const docs = await Attendance.find({
    userId,
    dateKey: { $regex: prefix },
  })
    .sort({ dateKey: 1 })
    .lean();

  return docs.map(formatRecord);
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
  reason = "",
}) => {
  if (!dateKey) {
    throw new ApiError(400, "dateKey is required");
  }

  let record = await Attendance.findOne({ userId, dateKey });
  const parsedIn = inTime ? parseIstDateTime(dateKey, inTime) : null;
  const parsedOut = outTime ? parseIstDateTime(dateKey, outTime) : null;

  const finalIn = parsedIn || record?.inTimestamp || null;
  const finalOut = parsedOut || record?.outTimestamp || null;

  if (finalIn && finalOut && finalOut.getTime() < finalIn.getTime()) {
    throw new ApiError(400, "Log Out time cannot be earlier than Log In time");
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
      reason: String(reason || "").trim(),
    });
  } else {
    record.inTimestamp = finalIn;
    record.outTimestamp = finalOut;
    record.workingSeconds = workingSeconds;
    record.reason = String(reason || "").trim();
    await record.save();
  }

  return formatRecord(record);
};
