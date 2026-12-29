import { AUDIT_ACTIONS, ROLES } from "../config/constants.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { comparePassword } from "../utils/crypto.js";
import { logActivity } from "../services/activity.service.js";
import {
  allocateYearlyLeaves,
  getTeamLeaveBalances,
  getUserLeaveBalance,
} from "../services/leave.service.js";
import { createLeaveNotification } from "../services/notification.service.js";

export const getMyBalance = asyncHandler(async (req, res) => {
  const { year, userId } = req.query;
  const balance = await getUserLeaveBalance({
    targetUserId: userId || req.user.id,
    requester: req.user,
    year,
  });
  return sendSuccess(res, 200, "Leave balance fetched", { balance });
});

export const applyLeave = asyncHandler(async (req, res) => {
  const { userId, dateKey, reason, leaveType } = req.body || {};
  const targetUserId =
    req.user.role === ROLES.OWNER && userId ? userId : req.user.id;

  const notification = await createLeaveNotification({
    requester: req.user,
    targetUserId,
    dateKey,
    reason,
    leaveType,
  });

  const message =
    req.user.role === ROLES.OWNER
      ? "Leave request sent to the other owner"
      : "Leave request sent to owners";

  return sendSuccess(res, 201, message, { notification });
});

export const getTeamBalances = asyncHandler(async (req, res) => {
  const { year } = req.query;
  const result = await getTeamLeaveBalances({ year });
  return sendSuccess(res, 200, "Team leave balances fetched", result);
});

export const setYearlyLeaves = asyncHandler(async (req, res) => {
  const { target, year, totalLeaves, password } = req.body || {};
  if (typeof password !== "string" || !password) {
    throw new ApiError(400, "Password is required to save leave quota");
  }

  const actorDoc = await User.findById(req.user.id).select("+passwordHash");
  if (!actorDoc || !actorDoc.isActive) {
    throw new ApiError(401, "User not found or inactive");
  }
  const isMatch = await comparePassword(password, actorDoc.passwordHash);
  if (!isMatch) {
    throw new ApiError(401, "Incorrect password");
  }

  const result = await allocateYearlyLeaves({
    target,
    year,
    totalLeaves,
    actor: req.user,
  });

  const targetLabel =
    result.count === 1
      ? result.records[0]?.user?.name || "User"
      : `${result.count} staff members`;

  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "LEAVE_BALANCE",
    entityId: result.records[0]?.id || undefined,
    entityName: targetLabel,
    summary: `Set ${result.year} yearly leaves to ${result.totalLeaves} days for ${targetLabel}`,
    changes: [
      {
        field: `Yearly Quota (${result.year})`,
        oldValue: result.previousTotalLeaves != null ? `${result.previousTotalLeaves} days` : "Previous",
        newValue: `${result.totalLeaves} days`,
      },
    ],
  });

  return sendSuccess(
    res,
    200,
    `Yearly leaves (${result.totalLeaves} days) saved for ${targetLabel}`,
    result
  );
});
