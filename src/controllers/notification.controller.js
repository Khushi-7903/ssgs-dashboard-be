import { AUDIT_ACTIONS, ROLES } from "../config/constants.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { logActivity } from "../services/activity.service.js";
import {
  createTimeChangeNotification,
  getEmployeeUnreadAlertCount,
  getPendingNotificationCount,
  listEmployeeAlerts,
  listNotifications,
  markEmployeeAlertsRead,
  reviewNotification,
} from "../services/notification.service.js";
import { registerSseClient } from "../services/sse.service.js";

export const streamNotifications = (req, res) => {
  registerSseClient({
    userId: req.user.id,
    role: req.user.role,
    req,
    res,
  });
};

export const requestTimeChange = asyncHandler(async (req, res) => {
  const { userId, dateKey, inTime, outTime, reason } = req.body || {};
  const targetUserId = req.user.role === 1 && userId ? userId : req.user.id;

  const notification = await createTimeChangeNotification({
    requester: req.user,
    targetUserId,
    dateKey,
    inTime,
    outTime,
    reason,
  });

  const message =
    req.user.role === ROLES.OWNER
      ? "Time change approval request sent to the other owner"
      : "Time change approval request sent to owners";

  return sendSuccess(res, 201, message, {
    notification,
  });
});

export const getNotifications = asyncHandler(async (req, res) => {
  const { status, type } = req.query;
  const notifications = await listNotifications({
    viewerId: req.user.id,
    status,
    type,
  });
  return sendSuccess(res, 200, "Notifications fetched", { notifications });
});

export const getPendingCount = asyncHandler(async (req, res) => {
  const count = await getPendingNotificationCount({ viewerId: req.user.id });
  return sendSuccess(res, 200, "Pending count fetched", { count });
});

export const reviewRequest = asyncHandler(async (req, res) => {
  const { decision } = req.body || {};
  const notification = await reviewNotification({
    id: req.params.id,
    reviewer: req.user,
    decision,
  });

  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: notification.type,
    entityId: notification.id,
    entityName: notification.requesterName,
    summary: `${decision} ${notification.type.toLowerCase().replace("_", " ")} request by ${notification.requesterName} for ${notification.dateKey}`,
    changes: [
      {
        field: "Request Status",
        oldValue: "PENDING",
        newValue: decision,
      },
    ],
  });

  return sendSuccess(res, 200, `Request ${decision.toLowerCase()}`, {
    notification,
  });
});

export const getMyAlerts = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const alerts = await listEmployeeAlerts({
    userId: req.user.id,
    status,
  });
  return sendSuccess(res, 200, "Alerts fetched", { alerts });
});

export const getMyAlertsUnreadCount = asyncHandler(async (req, res) => {
  const count = await getEmployeeUnreadAlertCount({ userId: req.user.id });
  return sendSuccess(res, 200, "Unread alert count fetched", { count });
});

export const markMyAlertsRead = asyncHandler(async (req, res) => {
  const modifiedCount = await markEmployeeAlertsRead({ userId: req.user.id });
  return sendSuccess(res, 200, "Alerts marked as read", { modifiedCount });
});
