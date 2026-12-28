import { Router } from "express";
import { ROLES } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  getInquiries,
  patchInquiry,
  postInquiry,
  postInquiryNote,
  removeInquiry,
} from "../controllers/inquiry.controller.js";

const router = Router();

router.use(requireAuth, requireRole(ROLES.OWNER));

router.get("/", getInquiries);
router.post("/", postInquiry);
router.patch("/:id", patchInquiry);
router.post("/:id/notes", postInquiryNote);
router.delete("/:id", removeInquiry);

export default router;
