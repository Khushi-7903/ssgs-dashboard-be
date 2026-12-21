import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  addEmployee,
  editUser,
  getUsers,
  removeUser,
} from "../controllers/user.controller.js";

const router = Router();

router.use(requireAuth, requireRole(ROLES.OWNER));

router.get("/", getUsers);
router.post("/", addEmployee);
router.patch("/:id", editUser);
router.delete("/:id", removeUser);

export default router;
