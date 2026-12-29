import { APPROVAL_STATUS, NOTIFICATION_TYPES, ROLES } from "../config/constants.js";
import { Attendance } from "../models/Attendance.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import {
  assertActiveUser,
  assertValidObjectId,
  isValidCalendarDateKey,
} from "../utils/validators.js";
import {
  applyLeaveReasonToAttendance,
  isLeaveRecord,
  upsertAttendanceEntry,
} from "./attendance.service.js";
import { deductApprovedLeave, getMyLeaveBalance } from "./leave.service.js";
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
  targetUserName: doc.targetUserName || "",
  targetUserUsername: doc.targetUserUsername || "",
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
  targetUserName: doc.targetUserName || "",
  targetUserUsername: doc.targetUserUsername || "",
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
  if (!isValidCalendarDateKey(String(dateKey || ""))) {
    throw new ApiError(400, "Valid dateKey (YYYY-MM-DD) is required");
  }
  if (String(dateKey) > getDateKey()) {
    throw new ApiError(
      400,
      "Cannot request attendance change for future dates"
    );
  }

  const cleanInTime = String(inTime || "").trim();
  const cleanOutTime = String(outTime || "").trim();
  const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

  if (!cleanInTime && !cleanOutTime) {
    throw new ApiError(400, "Please provide at least Log In or Log Out time");
  }
  if (cleanInTime && !hhmmRegex.test(cleanInTime)) {
    throw new ApiError(400, "Invalid Log In time format (expected HH:mm)");
  }
  if (cleanOutTime && !hhmmRegex.test(cleanOutTime)) {
    throw new ApiError(400, "Invalid Log Out time format (expected HH:mm)");
  }

  const finalTargetUserId = targetUserId || requester.id;
  assertValidObjectId(finalTargetUserId, "targetUserId");
  const targetUser = await assertActiveUser(finalTargetUserId);

  const existingLeave = await Notification.findOne({
    type: NOTIFICATION_TYPES.LEAVE,
    targetUserId: finalTargetUserId,
    dateKey,
    status: { $in: [APPROVAL_STATUS.PENDING, APPROVAL_STATUS.APPROVED] },
  }).lean();
  if (existingLeave) {
    throw new ApiError(
      400,
      `Cannot request attendance change because a leave request for ${dateKey} is ${existingLeave.status.toLowerCase()}.`
    );
  }

  const existingPending = await Notification.findOne({
    type: NOTIFICATION_TYPES.TIME_CHANGE,
    targetUserId: finalTargetUserId,
    dateKey,
    status: APPROVAL_STATUS.PENDING,
  }).lean();
  if (existingPending) {
    throw new ApiError(
      400,
      `A pending attendance change request already exists for ${dateKey}.`
    );
  }

  const existingAttendance = await Attendance.findOne({
    userId: finalTargetUserId,
    dateKey,
  }).lean();

  if (isLeaveRecord(existingAttendance)) {
    throw new ApiError(400, "Cannot edit attendance on a leave day");
  }

  const parseIst = (dk, hhmm) => new Date(`${dk}T${hhmm}:00+05:30`);
  const effectiveIn = cleanInTime
    ? parseIst(dateKey, cleanInTime)
    : existingAttendance?.inTimestamp
      ? new Date(existingAttendance.inTimestamp)
      : null;
  const effectiveOut = cleanOutTime
    ? parseIst(dateKey, cleanOutTime)
    : existingAttendance?.outTimestamp
      ? new Date(existingAttendance.outTimestamp)
      : null;
  if (
    effectiveIn &&
    effectiveOut &&
    effectiveOut.getTime() <= effectiveIn.getTime()
  ) {
    throw new ApiError(400, "Log Out time must be after Log In time");
  }

  const doc = await Notification.create({
    type: NOTIFICATION_TYPES.TIME_CHANGE,
    requesterId: requester.id,
    requesterName: requester.name,
    requesterUsername: requester.username,
    targetUserId: finalTargetUserId,
    targetUserName: targetUser.name,
    targetUserUsername: targetUser.username,
    dateKey,
    payload: {
      oldInTime: toIstHHmm(existingAttendance?.inTimestamp),
      oldOutTime: toIstHHmm(existingAttendance?.outTimestamp),
      inTime: cleanInTime,
      outTime: cleanOutTime,
      reason: cleanReason,
    },
    status: APPROVAL_STATUS.PENDING,
  });

  emitToRole(
    ROLES.OWNER,
    "notification:created",
    {
      id: doc._id,
      type: doc.type,
      dateKey: doc.dateKey,
    },
    { excludeUserId: requester.role === ROLES.OWNER ? requester.id : null }
  );

  return formatNotification(doc);
};

export const createLeaveNotification = async ({
  requester,
  targetUserId,
  dateKey,
  reason = "",
  leaveType = "PAID",
}) => {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new ApiError(400, "Leave reason is mandatory");
  }
  if (!isValidCalendarDateKey(String(dateKey || ""))) {
    throw new ApiError(400, "Valid dateKey (YYYY-MM-DD) is required");
  }

  const year = Number(String(dateKey).slice(0, 4));
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    throw new ApiError(400, "Year must be between 2020 and 2100");
  }

  const cleanLeaveType = String(leaveType || "PAID").toUpperCase();
  if (cleanLeaveType !== "PAID" && cleanLeaveType !== "UNPAID") {
    throw new ApiError(400, "Leave type must be PAID or UNPAID");
  }

  const finalTargetUserId = targetUserId || requester.id;
  assertValidObjectId(finalTargetUserId, "targetUserId");
  const targetUser = await assertActiveUser(finalTargetUserId);

  const pendingTimeChange = await Notification.findOne({
    type: NOTIFICATION_TYPES.TIME_CHANGE,
    targetUserId: finalTargetUserId,
    dateKey,
    status: APPROVAL_STATUS.PENDING,
  }).lean();
  if (pendingTimeChange) {
    throw new ApiError(
      400,
      `Cannot apply for leave on ${dateKey} while an attendance change request is pending.`
    );
  }

  const existingAttendance = await Attendance.findOne({
    userId: finalTargetUserId,
    dateKey,
  }).lean();
  if (existingAttendance?.inTimestamp || existingAttendance?.outTimestamp) {
    throw new ApiError(
      400,
      `Cannot apply for leave on ${dateKey} because attendance is already recorded.`
    );
  }

  const balance = await getMyLeaveBalance({ userId: finalTargetUserId, year });
  if (cleanLeaveType === "PAID") {
    if (!balance?.isConfigured) {
      throw new ApiError(
        400,
        `Leave quota is not configured for ${year}. Please meet the Owner or apply for Unpaid leave.`
      );
    }
    const pendingPaidCount = await Notification.countDocuments({
      type: NOTIFICATION_TYPES.LEAVE,
      targetUserId: finalTargetUserId,
      dateKey: { $regex: `^${year}-` },
      "payload.leaveType": "PAID",
      status: APPROVAL_STATUS.PENDING,
    });
    if (balance.remainingLeaves - pendingPaidCount < 1) {
      throw new ApiError(
        400,
        `Your set leave quota for ${year} is finished. Please meet the Owner or select Unpaid leave.`
      );
    }
  }

  const existing = await Notification.findOne({
    type: NOTIFICATION_TYPES.LEAVE,
    targetUserId: finalTargetUserId,
    dateKey,
    status: { $in: [APPROVAL_STATUS.PENDING, APPROVAL_STATUS.APPROVED] },
  }).lean();

  if (existing) {
    throw new ApiError(
      400,
      `A leave request for ${dateKey} is already ${existing.status.toLowerCase()}.`
    );
  }

  const doc = await Notification.create({
    type: NOTIFICATION_TYPES.LEAVE,
    requesterId: requester.id,
    requesterName: requester.name,
    requesterUsername: requester.username,
    targetUserId: finalTargetUserId,
    targetUserName: targetUser.name,
    targetUserUsername: targetUser.username,
    dateKey,
    payload: {
      reason: cleanReason,
      leaveType: cleanLeaveType,
    },
    status: APPROVAL_STATUS.PENDING,
  });

  emitToRole(
    ROLES.OWNER,
    "notification:created",
    {
      id: doc._id,
      type: doc.type,
      dateKey: doc.dateKey,
    },
    { excludeUserId: requester.role === ROLES.OWNER ? requester.id : null }
  );

  return formatNotification(doc);
};

const shouldExcludeSelfRequests = async (viewerId) => {
  if (!viewerId) return false;
  const otherOwnersCount = await User.countDocuments({
    role: ROLES.OWNER,
    isActive: true,
    _id: { $ne: viewerId },
  });
  return otherOwnersCount > 0;
};

export const listNotifications = async ({
  viewerId = null,
  status = "",
  type = "",
} = {}) => {
  const filter = {};
  if (await shouldExcludeSelfRequests(viewerId)) {
    filter.requesterId = { $ne: viewerId };
  }
  if (status) filter.status = String(status).toUpperCase();
  if (type) filter.type = String(type).toUpperCase();

  const docs = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(150)
    .lean();

  return docs.map(formatNotification);
};

export const getPendingNotificationCount = async ({ viewerId = null } = {}) => {
  const filter = { status: APPROVAL_STATUS.PENDING };
  if (await shouldExcludeSelfRequests(viewerId)) {
    filter.requesterId = { $ne: viewerId };
  }
  return Notification.countDocuments(filter);
};

export const reviewNotification = async ({ id, reviewer, decision }) => {
  assertValidObjectId(id, "notification ID");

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
  if (String(doc.requesterId) === String(reviewer.id)) {
    const otherOwnersCount = await User.countDocuments({
      role: ROLES.OWNER,
      isActive: true,
      _id: { $ne: reviewer.id },
    });
    if (otherOwnersCount > 0) {
      throw new ApiError(
        403,
        "You cannot review your own request. Another owner must review it."
      );
    }
  }
  if (doc.status !== APPROVAL_STATUS.PENDING) {
    throw new ApiError(400, `Request is already ${doc.status.toLowerCase()}`);
  }

  if (cleanDecision === APPROVAL_STATUS.APPROVED) {
    await assertActiveUser(doc.targetUserId);

    if (doc.type === NOTIFICATION_TYPES.LEAVE) {
      const existingAtt = await Attendance.findOne({
        userId: doc.targetUserId,
        dateKey: doc.dateKey,
      }).lean();
      if (existingAtt && (existingAtt.inTimestamp || existingAtt.outTimestamp)) {
        throw new ApiError(
          400,
          `Cannot approve leave for ${doc.dateKey} because attendance is already recorded.`
        );
      }
    }
  }

  const claimed = await Notification.findOneAndUpdate(
    { _id: id, status: APPROVAL_STATUS.PENDING },
    {
      $set: {
        status: cleanDecision,
        reviewedById: reviewer.id,
        reviewedByName: reviewer.name,
        reviewedAt: new Date(),
        employeeSeenAt: null,
      },
    },
    { new: true }
  );

  if (!claimed) {
    throw new ApiError(400, "This request has already been reviewed");
  }

  if (cleanDecision === APPROVAL_STATUS.APPROVED) {
    try {
      if (claimed.type === NOTIFICATION_TYPES.TIME_CHANGE) {
        await upsertAttendanceEntry({
          userId: claimed.targetUserId,
          dateKey: claimed.dateKey,
          inTime: claimed.payload?.inTime || "",
          outTime: claimed.payload?.outTime || "",
        });
      } else if (claimed.type === NOTIFICATION_TYPES.LEAVE) {
        const approvedLeaveType = claimed.payload?.leaveType || "PAID";
        await deductApprovedLeave({
          userId: claimed.targetUserId,
          dateKey: claimed.dateKey,
          days: 1,
          leaveType: approvedLeaveType,
        });
        await applyLeaveReasonToAttendance({
          userId: claimed.targetUserId,
          dateKey: claimed.dateKey,
          reason: claimed.payload?.reason || "",
          leaveType: approvedLeaveType,
        });
      }
    } catch (err) {
      await Notification.findByIdAndUpdate(id, {
        $set: {
          status: APPROVAL_STATUS.PENDING,
          reviewedById: null,
          reviewedByName: "",
          reviewedAt: null,
          employeeSeenAt: null,
        },
      });
      throw err;
    }
  }

  const alertPayload = formatEmployeeAlert(claimed);
  emitToUser(claimed.targetUserId, "notification:reviewed", alertPayload);
  if (String(claimed.requesterId) !== String(claimed.targetUserId)) {
    emitToUser(claimed.requesterId, "notification:reviewed", alertPayload);
  }
  emitToRole(ROLES.OWNER, "notification:reviewed", {
    id: claimed._id,
    type: claimed.type,
    status: claimed.status,
    dateKey: claimed.dateKey,
    targetUserId: claimed.targetUserId,
  });

  return formatNotification(claimed);
};

const employeeAlertFilter = (userId) => ({
  $or: [{ targetUserId: userId }, { requesterId: userId }],
});

export const listEmployeeAlerts = async ({ userId, status = "" } = {}) => {
  const cleanStatus = String(status || "").toUpperCase();
  const filter = {
    ...employeeAlertFilter(userId),
    ...(cleanStatus ? { status: cleanStatus } : {}),
  };

  const docs = await Notification.find(filter)
    .sort({ updatedAt: -1, createdAt: -1 })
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
