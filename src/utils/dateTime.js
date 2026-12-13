import { MIN_WORKING_MINUTES } from "../config/constants.js";

const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Returns YYYY-MM-DD in IST for consistent daily attendance grouping.
 */
export const getDateKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));

export const calculateWorkingMinutes = (checkInTime, checkOutTime) => {
  if (!checkInTime || !checkOutTime) return 0;
  const diffMs = new Date(checkOutTime).getTime() - new Date(checkInTime).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
};

export const isUnderMinWorkingHours = (workingMinutes) =>
  Number(workingMinutes) < MIN_WORKING_MINUTES;

export const calculateLeaveDays = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(0, diffDays);
};

export const formatDuration = (minutes = 0) => {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
};
