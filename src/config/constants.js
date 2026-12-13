export const ROLES = {
  OWNER: "OWNER",
  EMPLOYEE: "EMPLOYEE",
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
export const DEFAULT_TOTAL_LEAVES = 18;
export const BCRYPT_SALT_ROUNDS = 10;

export const COOKIE_NAMES = {
  ACCESS_TOKEN: "ssgs_token",
};
