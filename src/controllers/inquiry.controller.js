import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import {
  addInquiryNote,
  createInquiry,
  deleteInquiry,
  listInquiries,
  updateInquiry,
} from "../services/inquiry.service.js";

export const getInquiries = asyncHandler(async (req, res) => {
  const { year, month, date, status, search, mode } = req.query;
  const result = await listInquiries({ year, month, date, status, search, mode });
  return sendSuccess(res, 200, "Inquiries fetched", result);
});

export const postInquiry = asyncHandler(async (req, res) => {
  const inquiry = await createInquiry({
    actor: req.user,
    payload: req.body,
  });
  return sendSuccess(res, 201, "Inquiry created successfully", { inquiry });
});

export const patchInquiry = asyncHandler(async (req, res) => {
  const inquiry = await updateInquiry({
    id: req.params.id,
    actor: req.user,
    payload: req.body,
  });
  return sendSuccess(res, 200, "Inquiry updated successfully", { inquiry });
});

export const postInquiryNote = asyncHandler(async (req, res) => {
  const inquiry = await addInquiryNote({
    id: req.params.id,
    actor: req.user,
    payload: req.body,
  });
  return sendSuccess(res, 201, "Note added successfully", { inquiry });
});

export const removeInquiry = asyncHandler(async (req, res) => {
  const deleted = await deleteInquiry({
    id: req.params.id,
    actor: req.user,
  });
  return sendSuccess(res, 200, "Inquiry deleted successfully", deleted);
});
