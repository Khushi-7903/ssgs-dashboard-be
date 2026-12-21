export const ROLES = {
  OWNER: 1,
  EMPLOYEE: 2,
};

export const ROLE_LABELS = {
  [ROLES.OWNER]: "Owner",
  [ROLES.EMPLOYEE]: "Employee",
};

export const LEAVE_STATUS = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
};

export const LEAVE_TYPES = {
  CASUAL: "CASUAL",
  SICK: "SICK",
  PAID: "PAID",
};

export const MIN_WORKING_HOURS = 7;
export const MIN_WORKING_MINUTES = MIN_WORKING_HOURS * 60; // 420 minutes
export const MIN_WORKING_SECONDS = MIN_WORKING_HOURS * 3600; // 25200 seconds
export const DEFAULT_TOTAL_LEAVES = 18;
export const BCRYPT_SALT_ROUNDS = 10;

export const COOKIE_NAMES = {
  ACCESS_TOKEN: "ssgs_token",
};

export const AUDIT_ACTIONS = {
  CREATE: "CREATE",
  UPDATE: "UPDATE",
  DELETE: "DELETE",
};

export const APPROVAL_STATUS = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
};

export const NOTIFICATION_TYPES = {
  TIME_CHANGE: "TIME_CHANGE",
  LEAVE: "LEAVE",
};
