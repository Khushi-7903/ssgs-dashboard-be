import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { deleteActivityLog, listActivityLogs } from "../services/activity.service.js";

export const getHistory = asyncHandler(async (req, res) => {
  const { action, entityType, limit } = req.query;
  const logs = await listActivityLogs({ action, entityType, limit });
  return sendSuccess(res, 200, "Activity history fetched", { logs });
});

export const removeHistory = asyncHandler(async (req, res) => {
  const deleted = await deleteActivityLog(req.params.id);
  return sendSuccess(res, 200, "Activity log deleted", deleted);
});
