import { AUDIT_ACTIONS } from "../config/constants.js";
import { INQUIRY_STATUSES, Inquiry } from "../models/Inquiry.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { logActivity } from "./activity.service.js";

const VALID_STATUS_SET = new Set(Object.values(INQUIRY_STATUSES));

const getTimeHHmm = (date = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(date));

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
  startedDate: doc.startedDate || "",
  startedTime: doc.startedTime || "",
  completedDate: doc.completedDate || "",
  completedTime: doc.completedTime || "",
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
  date,
  status,
  search,
  mode,
} = {}) => {
  const currentMonthKey = getDateKey().slice(0, 7);
  const baseFilter = {};

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
    const d = String(date).trim();
    baseFilter.$or = [
      { inquiryDate: d },
      { startedDate: d },
      { completedDate: d },
      { "notes.noteDate": d },
    ];
  } else if (mode === "history") {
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
  } else if (year && String(year) !== "ALL" && month && String(month) !== "ALL") {
    const y = Number(year);
    const m = String(Number(month)).padStart(2, "0");
    if (Number.isFinite(y) && Number(month) >= 1 && Number(month) <= 12) {
      const regex = new RegExp(`^${y}-${m}-`);
      baseFilter.$or = [
        { inquiryDate: regex },
        { startedDate: regex },
        { completedDate: regex },
        { "notes.noteDate": regex },
      ];
    }
  } else if (year && String(year) !== "ALL") {
    const y = Number(year);
    if (Number.isFinite(y)) {
      const regex = new RegExp(`^${y}-`);
      baseFilter.$or = [
        { inquiryDate: regex },
        { startedDate: regex },
        { completedDate: regex },
        { "notes.noteDate": regex },
      ];
    }
  } else if (month && String(month) !== "ALL") {
    const m = String(Number(month)).padStart(2, "0");
    if (Number(month) >= 1 && Number(month) <= 12) {
      const regex = new RegExp(`^\\d{4}-${m}-`);
      baseFilter.$or = [
        { inquiryDate: regex },
        { startedDate: regex },
        { completedDate: regex },
        { "notes.noteDate": regex },
      ];
    }
  }

  const queryFilter =
    baseFilter.$or && search && String(search).trim()
      ? { $and: [baseFilter] }
      : { ...baseFilter };

  if (status && VALID_STATUS_SET.has(status)) {
    queryFilter.status = status;
  }

  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    const searchOr = [
      { projectName: regex },
      { location: regex },
      { email: regex },
      { contact: regex },
      { information: regex },
      { description: regex },
    ];
    if (queryFilter.$and) {
      queryFilter.$and.push({ $or: searchOr });
    } else {
      queryFilter.$or = searchOr;
    }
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

  const cleanTime = String(payload.inquiryTime || "").trim();
  const isStartedOrDone =
    status === INQUIRY_STATUSES.IN_PROGRESS ||
    status === INQUIRY_STATUSES.COMPLETED;
  const isDone = status === INQUIRY_STATUSES.COMPLETED;

  const created = await Inquiry.create({
    inquiryDate,
    inquiryTime: cleanTime,
    monthKey: buildMonthKey(inquiryDate),
    projectName,
    location: String(payload.location || "").trim(),
    email: String(payload.email || "").trim().toLowerCase(),
    contact: String(payload.contact || "").trim(),
    information: String(payload.information || "").trim(),
    description: String(payload.description || "").trim(),
    status,
    startedDate: isStartedOrDone ? inquiryDate : "",
    startedTime: isStartedOrDone ? cleanTime || getTimeHHmm() : "",
    completedDate: isDone ? inquiryDate : "",
    completedTime: isDone ? cleanTime || getTimeHHmm() : "",
    notes,
    createdBy: actor.id,
  });

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.CREATE,
    entityType: "WORK",
    entityId: created._id,
    entityName: projectName,
    summary: `Created work "${projectName}" (${inquiryDate})`,
  });

  return formatInquiry(created);
};

export const updateInquiry = async ({ id, actor, payload = {} }) => {
  const doc = await Inquiry.findById(id);
  if (!doc) {
    throw new ApiError(404, "Inquiry not found");
  }

  const changes = [];
  const trackChange = (field, oldVal, newVal) => {
    const oldStr = String(oldVal ?? "");
    const newStr = String(newVal ?? "");
    if (oldStr !== newStr) {
      changes.push({ field, oldValue: oldStr || "--", newValue: newStr || "--" });
    }
  };

  if (payload.projectName !== undefined) {
    const cleanName = String(payload.projectName).trim();
    if (!cleanName) throw new ApiError(400, "Project name cannot be empty");
    trackChange("Project Name", doc.projectName, cleanName);
    doc.projectName = cleanName;
  }

  if (payload.inquiryDate !== undefined) {
    const cleanDate = String(payload.inquiryDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      throw new ApiError(400, "Valid inquiry date (YYYY-MM-DD) is required");
    }
    trackChange("Date", doc.inquiryDate, cleanDate);
    doc.inquiryDate = cleanDate;
    doc.monthKey = buildMonthKey(cleanDate);
  }

  if (payload.inquiryTime !== undefined) {
    const nextVal = String(payload.inquiryTime || "").trim();
    trackChange("Time", doc.inquiryTime, nextVal);
    doc.inquiryTime = nextVal;
  }
  if (payload.location !== undefined) {
    const nextVal = String(payload.location || "").trim();
    trackChange("Location", doc.location, nextVal);
    doc.location = nextVal;
  }
  if (payload.email !== undefined) {
    const nextVal = String(payload.email || "").trim().toLowerCase();
    trackChange("Email", doc.email, nextVal);
    doc.email = nextVal;
  }
  if (payload.contact !== undefined) {
    const nextVal = String(payload.contact || "").trim();
    trackChange("Contact", doc.contact, nextVal);
    doc.contact = nextVal;
  }
  if (payload.information !== undefined) {
    const nextVal = String(payload.information || "").trim();
    trackChange("Information", doc.information, nextVal);
    doc.information = nextVal;
  }
  if (payload.description !== undefined) {
    const nextVal = String(payload.description || "").trim();
    trackChange("Description", doc.description, nextVal);
    doc.description = nextVal;
  }
  if (payload.status !== undefined) {
    if (!VALID_STATUS_SET.has(payload.status)) {
      throw new ApiError(400, "Invalid inquiry status");
    }
    const prevStatus = doc.status;
    trackChange("Status", prevStatus, payload.status);
    doc.status = payload.status;

    if (payload.status === INQUIRY_STATUSES.IN_PROGRESS) {
      if (!doc.startedDate) {
        doc.startedDate = getDateKey();
        doc.startedTime = getTimeHHmm();
      }
      doc.completedDate = "";
      doc.completedTime = "";
    } else if (payload.status === INQUIRY_STATUSES.COMPLETED) {
      if (!doc.startedDate) {
        doc.startedDate = getDateKey();
        doc.startedTime = getTimeHHmm();
      }
      if (!doc.completedDate || prevStatus !== INQUIRY_STATUSES.COMPLETED) {
        doc.completedDate = getDateKey();
        doc.completedTime = getTimeHHmm();
      }
    } else if (payload.status === INQUIRY_STATUSES.INQUIRY) {
      doc.completedDate = "";
      doc.completedTime = "";
    }
  }

  await doc.save();

  await logActivity({
    actor,
    action: AUDIT_ACTIONS.UPDATE,
    entityType: "WORK",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Updated work "${doc.projectName}" (status: ${doc.status})`,
    changes: changes.length > 0 ? changes : null,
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
    entityType: "WORK",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Added note to work "${doc.projectName}" (${noteDate})`,
    changes: [
      {
        field: "Progress Note",
        oldValue: "--",
        newValue: `${noteDate}: ${description}`,
      },
    ],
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
    entityType: "WORK",
    entityId: doc._id,
    entityName: doc.projectName,
    summary: `Deleted work "${doc.projectName}"`,
  });

  return { id: String(doc._id) };
};
