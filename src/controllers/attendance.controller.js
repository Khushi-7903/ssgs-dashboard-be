import { AUDIT_ACTIONS } from "../config/constants.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { logActivity } from "../services/activity.service.js";
import {
  getMonthlyAttendance,
  getTodayAttendanceRecord,
  punchIn,
  punchOut,
  recordLoginAttendance,
  recordLogoutAttendance,
  upsertAttendanceEntry,
} from "../services/attendance.service.js";
import { ApiError } from "../utils/ApiError.js";

export const checkIn = asyncHandler(async (req, res) => {
  const { lat = null, lng = null, accuracy = null } = req.body || {};
  const record = await punchIn({ userId: req.user.id, lat, lng, accuracy });
  return sendSuccess(res, 201, "Logged in successfully", { record });
});

export const checkOut = asyncHandler(async (req, res) => {
  const { lat = null, lng = null, accuracy = null } = req.body || {};
  const record = await punchOut({ userId: req.user.id, lat, lng, accuracy });
  return sendSuccess(res, 200, "Logged out successfully", { record });
});

export const autoLogin = asyncHandler(async (req, res) => {
  const { lat = null, lng = null, accuracy = null } = req.body || {};
  const record = await recordLoginAttendance({
    userId: req.user.id,
    lat,
    lng,
    accuracy,
  });
  return sendSuccess(res, 200, "Login attendance recorded", { record });
});

export const autoLogout = asyncHandler(async (req, res) => {
  const { lat = null, lng = null, accuracy = null } = req.body || {};
  const record = await recordLogoutAttendance({
    userId: req.user.id,
    lat,
    lng,
    accuracy,
  });
  return sendSuccess(res, 200, "Logout attendance recorded", { record });
});

export const getToday = asyncHandler(async (req, res) => {
  const record = await getTodayAttendanceRecord(req.user.id);
  return sendSuccess(res, 200, "Today attendance fetched", { record });
});

export const getMyLogs = asyncHandler(async (req, res) => {
  const { year, month } = req.query;
  const records = await getMonthlyAttendance({
    userId: req.user.id,
    year,
    month,
  });
  return sendSuccess(res, 200, "Attendance records fetched", { records });
});

export const getTeamLogs = asyncHandler(async (req, res) => {
  const { userId, year, month } = req.query;
  if (!userId) {
    throw new ApiError(400, "userId query parameter is required");
  }
  const records = await getMonthlyAttendance({ userId, year, month });
  return sendSuccess(res, 200, "Team attendance records fetched", { records });
});

export const updateEntry = asyncHandler(async (req, res) => {
  const { userId, dateKey, inTime, outTime, reason } = req.body || {};
  const targetUserId = req.user.role === 1 && userId ? userId : req.user.id;

  const record = await upsertAttendanceEntry({
    userId: targetUserId,
    dateKey,
    inTime,
    outTime,
    reason,
  });

  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "ATTENDANCE",
    entityId: record.id,
    entityName: dateKey,
    summary: `Updated attendance for ${dateKey}${reason ? ` (${reason})` : ""}`,
  });

  return sendSuccess(res, 200, "Attendance updated successfully", { record });
});
