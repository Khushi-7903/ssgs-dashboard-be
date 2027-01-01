import { ActivityLog } from "../models/ActivityLog.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Reusable audit logger for tracking CREATE / UPDATE / DELETE actions.
 */
export const logActivity = async ({
  actor,
  action,
  entityType,
  entityId = "",
  entityName = "",
  summary,
  changes = null,
}) => {
  if (!actor?.id || !action || !entityType || !summary) return null;

  return ActivityLog.create({
    actorId: actor.id,
    actorName: actor.name,
    actorUsername: actor.username,
    action,
    entityType,
    entityId: String(entityId || ""),
    entityName,
    summary,
    changes,
  });
};

export const listActivityLogs = async ({ action = "", entityType = "", limit = 100 } = {}) => {
  const filter = {};
  if (action) filter.action = String(action).toUpperCase();
  if (entityType) filter.entityType = String(entityType).toUpperCase();

  const logs = await ActivityLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(Number(limit) || 100, 1), 250))
    .lean();

  return logs.map((item) => ({
    id: item._id,
    actorId: item.actorId,
    actorName: item.actorName,
    actorUsername: item.actorUsername,
    action: item.action,
    entityType: item.entityType,
    entityId: item.entityId,
    entityName: item.entityName,
    summary: item.summary,
    changes: item.changes,
    createdAt: item.createdAt,
  }));
};

export const deleteActivityLog = async (id) => {
  const deleted = await ActivityLog.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, "Activity log not found");
  }
  return { id: String(deleted._id) };
};
