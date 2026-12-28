import { AUDIT_ACTIONS } from "../config/constants.js";
import { INQUIRY_STATUSES, Inquiry } from "../models/Inquiry.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { logActivity } from "./activity.service.js";

const VALID_STATUS_SET = new Set(Object.values(INQUIRY_STATUSES));

const formatInquiry = (doc) => ({
  id: String(doc._id),
  inquiryDate: doc.inquiryDate,
  inquiryTime: doc.inquiryTime || "",
  monthKey: doc.monthKey,
  projectName: doc.projectName,
  location: doc.location || "",
  email: doc.email || "",
  contact: doc.contact || "",
  information: doc.information || "",
  description: doc.description || "",
  status: doc.status || INQUIRY_STATUSES.INQUIRY,
  notes: (doc.notes || []).map((n) => ({
    id: String(n._id),
    noteDate: n.noteDate,
    noteTime: n.noteTime || "",
    description: n.description,
    createdAt: n.createdAt,
  })),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const buildMonthKey = (dateStr) => {
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return dateStr.trim().slice(0, 7);
  }
  return getDateKey().slice(0, 7);
};

export const listInquiries = async ({
  year,
  month,
  status,
  search,
  mode,
} = {}) => {
  const currentMonthKey = getDateKey().slice(0, 7);
  const baseFilter = {};

  if (mode === "history") {
    if (year && month && String(month) !== "ALL") {
      const y = Number(year);
      const m = String(Number(month)).padStart(2, "0");
      if (Number.isFinite(y) && Number(month) >= 1 && Number(month) <= 12) {
        const requestedKey = `${y}-${m}`;
        baseFilter.monthKey =
          requestedKey < currentMonthKey ? requestedKey : "__none__";
      }
    } else if (year && String(month) === "ALL") {
      const y = Number(year);
      if (Number.isFinite(y)) {
        baseFilter.monthKey = {
          $regex: `^${y}-`,
          $lt: currentMonthKey,
        };
      } else {
        baseFilter.monthKey = { $lt: currentMonthKey };
      }
    } else {
      baseFilter.monthKey = { $lt: currentMonthKey };
    }
  } else if (year && month && String(month) !== "ALL") {
    const y = Number(year);
    const m = String(Number(month)).padStart(2, "0");
    if (Number.isFinite(y) && Number(month) >= 1 && Number(month) <= 12) {
      baseFilter.monthKey = `${y}-${m}`;
    }
  } else if (year && String(month) === "ALL") {
    const y = Number(year);
    if (Number.isFinite(y)) {
      baseFilter.monthKey = { $regex: `^${y}-` };
    }
  } else {
    baseFilter.monthKey = currentMonthKey;
  }

  const queryFilter = { ...baseFilter };

  if (status && VALID_STATUS_SET.has(status)) {
    queryFilter.status = status;
  }

  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    queryFilter.$or = [
      { projectName: regex },
      { location: regex },
      { email: regex },
      { contact: regex },
      { information: regex },
      { description: regex },
    ];
  }

  const [docs, monthDocs] = await Promise.all([
    Inquiry.find(queryFilter).sort({ inquiryDate: -1, createdAt: -1 }).lean(),
    Inquiry.find(baseFilter).select("status").lean(),
  ]);

  const summary = {
    total: monthDocs.length,
    inquiry: 0,
    inProgress: 0,
    completed: 0,
  };

  for (const item of monthDocs) {
    if (item.status === INQUIRY_STATUSES.INQUIRY) summary.inquiry += 1;
    else if (item.status === INQUIRY_STATUSES.IN_PROGRESS) summary.inProgress += 1;
    else if (item.status === INQUIRY_STATUSES.COMPLETED) summary.completed += 1;
  }

  return {
    inquiries: docs.map(formatInquiry),
    summary,
  };
};

export const createInquiry = async ({ actor, payload = {} }) => {
  const projectName = String(payload.projectName || "").trim();
  if (!projectName) {
    throw new ApiError(400, "Project name is required");
  }

  const inquiryDate =
    typeof payload.inquiryDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.inquiryDate.trim())
      ? payload.inquiryDate.trim()
      : getDateKey();

  const status = VALID_STATUS_SET.has(payload.status)
    ? payload.status
    : INQUIRY_STATUSES.INQUIRY;

  const notes = [];
  const initialNoteText = String(payload.note || "").trim();
  if (initialNoteText) {
    notes.push({
      noteDate: inquiryDate,
      noteTime: String(payload.inquiryTime || "").trim(),
      description: initialNoteText,
      createdBy: actor.id,
    });
  }

  const created = await Inquiry.create({
    inquiryDate,
    inquiryTime: String(payload.inquiryTime || "").trim(),
    monthKey: buildMonthKey(inquiryDate),
    projectName,
    location: String(payload.location || "").trim(),
    email: String(payload.email || "").trim().toLowerCase(),
    contact: String(payload.contact || "").trim(),
    information: String(payload.information || "").trim(),
    description: String(payload.description || "").trim(),
    status,
    notes,
    createdBy: actor.id,
  });

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.CREATE,
    entityType: "INQUIRY",
    entityId: created._id,
    entityName: projectName,
    summary: `Created inquiry "${projectName}" (${inquiryDate})`,
  });

  return formatInquiry(created);
};

export const updateInquiry = async ({ id, actor, payload = {} }) => {
  const doc = await Inquiry.findById(id);
  if (!doc) {
    throw new ApiError(404, "Inquiry not found");
  }

  if (payload.projectName !== undefined) {
    const cleanName = String(payload.projectName).trim();
    if (!cleanName) throw new ApiError(400, "Project name cannot be empty");
    doc.projectName = cleanName;
  }

  if (payload.inquiryDate !== undefined) {
    const cleanDate = String(payload.inquiryDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      throw new ApiError(400, "Valid inquiry date (YYYY-MM-DD) is required");
    }
    doc.inquiryDate = cleanDate;
    doc.monthKey = buildMonthKey(cleanDate);
  }

  if (payload.inquiryTime !== undefined) {
    doc.inquiryTime = String(payload.inquiryTime || "").trim();
  }
  if (payload.location !== undefined) {
    doc.location = String(payload.location || "").trim();
  }
  if (payload.email !== undefined) {
    doc.email = String(payload.email || "").trim().toLowerCase();
  }
  if (payload.contact !== undefined) {
    doc.contact = String(payload.contact || "").trim();
  }
  if (payload.information !== undefined) {
    doc.information = String(payload.information || "").trim();
  }
  if (payload.description !== undefined) {
    doc.description = String(payload.description || "").trim();
  }
  if (payload.status !== undefined) {
    if (!VALID_STATUS_SET.has(payload.status)) {
      throw new ApiError(400, "Invalid inquiry status");
    }
    doc.status = payload.status;
  }

  await doc.save();

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "INQUIRY",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Updated inquiry "${doc.projectName}" (status: ${doc.status})`,
  });

  return formatInquiry(doc);
};

export const addInquiryNote = async ({ id, actor, payload = {} }) => {
  const doc = await Inquiry.findById(id);
  if (!doc) {
    throw new ApiError(404, "Inquiry not found");
  }

  const description = String(payload.description || "").trim();
  if (!description) {
    throw new ApiError(400, "Note description is required");
  }

  const noteDate =
    typeof payload.noteDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.noteDate.trim())
      ? payload.noteDate.trim()
      : getDateKey();
  const noteTime = String(payload.noteTime || "").trim();

  doc.notes.push({
    noteDate,
    noteTime,
    description,
    createdBy: actor.id,
  });

  await doc.save();

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "INQUIRY",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Added note to inquiry "${doc.projectName}" (${noteDate})`,
  });

  return formatInquiry(doc);
};

export const deleteInquiry = async ({ id, actor }) => {
  const doc = await Inquiry.findByIdAndDelete(id);
  if (!doc) {
    throw new ApiError(404, "Inquiry not found");
  }

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.DELETE,
    entityType: "INQUIRY",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Deleted inquiry "${doc.projectName}"`,
  });

  return { id: String(doc._id) };
};
