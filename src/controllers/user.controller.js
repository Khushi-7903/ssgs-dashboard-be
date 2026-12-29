import { AUDIT_ACTIONS } from "../config/constants.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import { logActivity } from "../services/activity.service.js";
import {
  createEmployee,
  deleteUserById,
  listAllUsers,
  updateUserById,
} from "../services/user.service.js";

export const getUsers = asyncHandler(async (req, res) => {
  const users = await listAllUsers({
    activeOnly: req.query?.activeOnly === "true",
  });
  return sendSuccess(res, 200, "Users fetched successfully", { users });
});

export const addEmployee = asyncHandler(async (req, res) => {
  const employee = await createEmployee(req.body);
  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.CREATE,
    entityType: "USER",
    entityId: employee.id,
    entityName: employee.name,
    summary: `Added employee "${employee.name}" (@${employee.username})`,
  });
  return sendSuccess(res, 201, "Employee created successfully", {
    user: employee,
  });
});

export const editUser = asyncHandler(async (req, res) => {
  const updated = await updateUserById(req.params.id, req.body, req.user.id);
  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "USER",
    entityId: updated.id,
    entityName: updated.name,
    summary: `Updated member "${updated.name}" (@${updated.username})`,
  });
  return sendSuccess(res, 200, "User updated successfully", { user: updated });
});

export const removeUser = asyncHandler(async (req, res) => {
  const deleted = await deleteUserById(req.params.id, req.user.id);
  await logActivity({
    actor: req.user,
    action: AUDIT_ACTIONS.DELETE,
    entityType: "USER",
    entityId: deleted.id,
    entityName: deleted.name,
    summary: `Deleted member "${deleted.name}" (@${deleted.username})`,
  });
  return sendSuccess(res, 200, "User deleted successfully", { user: deleted });
});
