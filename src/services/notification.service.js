import { APPROVAL_STATUS, NOTIFICATION_TYPES, ROLES } from "../config/constants.js";
import { Attendance } from "../models/Attendance.js";
import { Notification } from "../models/Notification.js";
import { ApiError } from "../utils/ApiError.js";
import { upsertAttendanceEntry } from "./attendance.service.js";
import { emitToRole, emitToUser } from "./sse.service.js";

const toIstHHmm = (dateVal) => {
  if (!dateVal) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(dateVal));
};

const formatNotification = (doc) => ({
  id: doc._id,
  type: doc.type,
  requesterId: doc.requesterId,
  requesterName: doc.requesterName,
  requesterUsername: doc.requesterUsername,
  targetUserId: doc.targetUserId,
  dateKey: doc.dateKey,
  payload: doc.payload || {},
  status: doc.status,
  reviewedByName: doc.reviewedByName || "",
  reviewedAt: doc.reviewedAt || null,
  createdAt: doc.createdAt,
});

// Employee-facing alert format: intentionally omits reviewer identity
const formatEmployeeAlert = (doc) => ({
  id: doc._id,
  type: doc.type,
  targetUserId: doc.targetUserId,
  dateKey: doc.dateKey,
  payload: doc.payload || {},
  status: doc.status,
  reviewedAt: doc.reviewedAt || null,
  employeeSeenAt: doc.employeeSeenAt || null,
  createdAt: doc.createdAt,
});

export const createTimeChangeNotification = async ({
  requester,
  targetUserId,
  dateKey,
  inTime = "",
  outTime = "",
  reason = "",
}) => {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new ApiError(400, "Reason is mandatory");
  }
  if (!dateKey) {
    throw new ApiError(400, "dateKey is required");
  }

  const finalTargetUserId = targetUserId || requester.id;
  const existingAttendance = await Attendance.findOne({
    userId: finalTargetUserId,
    dateKey,
  }).lean();

  const doc = await Notification.create({
    type: NOTIFICATION_TYPES.TIME_CHANGE,
    requesterId: requester.id,
    requesterName: requester.name,
    requesterUsername: requester.username,
    targetUserId: finalTargetUserId,
    dateKey,
    payload: {
      oldInTime: toIstHHmm(existingAttendance?.inTimestamp),
      oldOutTime: toIstHHmm(existingAttendance?.outTimestamp),
      inTime: String(inTime || "").trim(),
      outTime: String(outTime || "").trim(),
      reason: cleanReason,
    },
    status: APPROVAL_STATUS.PENDING,
  });

  emitToRole(ROLES.OWNER, "notification:created", {
    id: doc._id,
    type: doc.type,
    dateKey: doc.dateKey,
  });

  return formatNotification(doc);
};

export const listNotifications = async ({ status = "", type = "" } = {}) => {
  const filter = {};
  if (status) filter.status = String(status).toUpperCase();
  if (type) filter.type = String(type).toUpperCase();

  const docs = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(150)
    .lean();

  return docs.map(formatNotification);
};

export const getPendingNotificationCount = async () => {
  return Notification.countDocuments({ status: APPROVAL_STATUS.PENDING });
};

export const reviewNotification = async ({ id, reviewer, decision }) => {
  const cleanDecision = String(decision || "").toUpperCase();
  if (
    cleanDecision !== APPROVAL_STATUS.APPROVED &&
    cleanDecision !== APPROVAL_STATUS.REJECTED
  ) {
    throw new ApiError(400, "Decision must be APPROVED or REJECTED");
  }

  const doc = await Notification.findById(id);
  if (!doc) {
    throw new ApiError(404, "Notification not found");
  }
  if (doc.status !== APPROVAL_STATUS.PENDING) {
    throw new ApiError(400, `Request is already ${doc.status.toLowerCase()}`);
  }

  if (
    cleanDecision === APPROVAL_STATUS.APPROVED &&
    doc.type === NOTIFICATION_TYPES.TIME_CHANGE
  ) {
    await upsertAttendanceEntry({
      userId: doc.targetUserId,
      dateKey: doc.dateKey,
      inTime: doc.payload?.inTime || "",
      outTime: doc.payload?.outTime || "",
      reason: doc.payload?.reason || "",
    });
  }

  doc.status = cleanDecision;
  doc.reviewedById = reviewer.id;
  doc.reviewedByName = reviewer.name;
  doc.reviewedAt = new Date();
  doc.employeeSeenAt = null;
  await doc.save();

  const alertPayload = formatEmployeeAlert(doc);
  emitToUser(doc.targetUserId, "notification:reviewed", alertPayload);
  if (String(doc.requesterId) !== String(doc.targetUserId)) {
    emitToUser(doc.requesterId, "notification:reviewed", alertPayload);
  }
  emitToRole(ROLES.OWNER, "notification:reviewed", {
    id: doc._id,
    status: doc.status,
    dateKey: doc.dateKey,
    targetUserId: doc.targetUserId,
  });

  return formatNotification(doc);
};

const employeeAlertFilter = (userId) => ({
  $or: [{ targetUserId: userId }, { requesterId: userId }],
});

export const listEmployeeAlerts = async ({ userId, status = "" } = {}) => {
  const cleanStatus = String(status || "").toUpperCase();
  const filter = {
    ...employeeAlertFilter(userId),
    status: cleanStatus
      ? cleanStatus
      : { $in: [APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.REJECTED] },
  };

  const docs = await Notification.find(filter)
    .sort({ reviewedAt: -1, createdAt: -1 })
    .limit(100)
    .lean();

  return docs.map(formatEmployeeAlert);
};

export const getEmployeeUnreadAlertCount = async ({ userId }) => {
  return Notification.countDocuments({
    ...employeeAlertFilter(userId),
    status: { $in: [APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.REJECTED] },
    employeeSeenAt: null,
  });
};

export const markEmployeeAlertsRead = async ({ userId }) => {
  const result = await Notification.updateMany(
    {
      ...employeeAlertFilter(userId),
      status: { $in: [APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.REJECTED] },
      employeeSeenAt: null,
    },
    { $set: { employeeSeenAt: new Date() } }
  );

  return result.modifiedCount || 0;
};
