import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { listActivityLogs } from "../services/activity.service.js";

export const getHistory = asyncHandler(async (req, res) => {
  const { action, entityType, limit } = req.query;
  const logs = await listActivityLogs({ action, entityType, limit });
  return sendSuccess(res, 200, "Activity history fetched", { logs });
});
