import { ROLES } from "../config/constants.js";
import { LeaveBalance } from "../models/LeaveBalance.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { getDateKey } from "../utils/dateTime.js";
import { assertActiveUser, assertValidObjectId } from "../utils/validators.js";

const parseYear = (year) => {
  const istYear = Number(getDateKey(new Date()).split("-")[0]);
  const y =
    year !== undefined && year !== "" && year !== null ? Number(year) : istYear;
  if (!Number.isInteger(y) || y < 2020 || y > 2100) {
    throw new ApiError(400, "Valid year is required");
  }
  return y;
};

const parseTotalLeaves = (totalLeaves) => {
  if (totalLeaves === "" || totalLeaves == null) {
    throw new ApiError(400, "Total leaves (days) is required");
  }
  const n = Number(totalLeaves);
  if (!Number.isFinite(n) || n < 0 || n > 366) {
    throw new ApiError(400, "Total leaves must be between 0 and 366 days");
  }
  return Math.round(n * 10) / 10;
};

const formatBalance = (doc, userDoc = null) => {
  const total = doc?.totalLeaves ?? 0;
  const used = doc?.usedLeaves ?? 0;
  const unpaid = doc?.unpaidLeaves ?? 0;
  const remaining = Math.max(0, Math.round((total - used) * 10) / 10);

  return {
    id: doc?._id ? String(doc._id) : null,
    userId: String(userDoc?._id || doc?.userId),
    year: doc?.year ?? null,
    totalLeaves: total,
    usedLeaves: used,
    unpaidLeaves: unpaid,
    remainingLeaves: remaining,
    isConfigured: Boolean(doc && doc.isConfigured !== false),
    updatedByName: doc?.updatedByName || "",
    updatedAt: doc?.updatedAt || null,
    user: userDoc
      ? {
          id: String(userDoc._id),
          name: userDoc.name,
          username: userDoc.username,
          email: userDoc.email,
          role: userDoc.role,
          designation: userDoc.designation || "",
        }
      : undefined,
  };
};

export const getMyLeaveBalance = async ({ userId, year }) => {
  assertValidObjectId(userId, "userId");
  await assertActiveUser(userId);
  const y = parseYear(year);
  const doc = await LeaveBalance.findOne({ userId, year: y }).lean();
  return {
    year: y,
    ...formatBalance(doc, { _id: userId }),
  };
};

export const getUserLeaveBalance = async ({
  targetUserId,
  requester,
  year,
}) => {
  const desiredId = String(targetUserId || requester.id);
  assertValidObjectId(desiredId, "targetUserId");
  if (requester.role !== ROLES.OWNER && desiredId !== String(requester.id)) {
    throw new ApiError(403, "You are not authorized to view this leave balance");
  }
  return getMyLeaveBalance({ userId: desiredId, year });
};

export const deductApprovedLeave = async ({
  userId,
  dateKey,
  days = 1,
  leaveType = "PAID",
}) => {
  const y = parseYear(String(dateKey || "").slice(0, 4));
  const cleanType =
    String(leaveType || "PAID").toUpperCase() === "UNPAID" ? "UNPAID" : "PAID";

  if (cleanType === "UNPAID") {
    const doc = await LeaveBalance.findOneAndUpdate(
      { userId, year: y },
      {
        $inc: { unpaidLeaves: days },
        $setOnInsert: { totalLeaves: 0, usedLeaves: 0, isConfigured: false },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return formatBalance(doc, { _id: userId });
  }

  const doc = await LeaveBalance.findOneAndUpdate(
    {
      userId,
      year: y,
      isConfigured: { $ne: false },
      $expr: { $gte: [{ $subtract: ["$totalLeaves", "$usedLeaves"] }, days] },
    },
    { $inc: { usedLeaves: days } },
    { new: true }
  );

  if (!doc) {
    const existing = await LeaveBalance.findOne({ userId, year: y }).lean();
    if (!existing || existing.isConfigured === false) {
      throw new ApiError(
        400,
        `Yearly leave quota for ${y} is not set for this user. Please set it in Manage Leave first.`
      );
    }
    const remaining = Math.max(
      0,
      Math.round(((existing.totalLeaves || 0) - (existing.usedLeaves || 0)) * 10) / 10
    );
    throw new ApiError(
      400,
      `Your leave quota for ${y} is finished (${remaining} days remaining). Please meet the owner or apply for Unpaid leave.`
    );
  }

  return formatBalance(doc, { _id: userId });
};

export const getTeamLeaveBalances = async ({ year }) => {
  const y = parseYear(year);
  const [users, balances] = await Promise.all([
    User.find({ isActive: true })
      .select("name username email role designation")
      .sort({ role: 1, name: 1 })
      .lean(),
    LeaveBalance.find({ year: y }).lean(),
  ]);

  const balanceByUser = new Map(balances.map((b) => [String(b.userId), b]));

  const records = users.map((u) => {
    const doc = balanceByUser.get(String(u._id)) || null;
    return {
      ...formatBalance(doc, u),
      year: y,
    };
  });

  return { year: y, records };
};

export const allocateYearlyLeaves = async ({
  target,
  year,
  totalLeaves,
  actor,
}) => {
  const y = parseYear(year);
  const cleanTotal = parseTotalLeaves(totalLeaves);
  const targetVal = String(target || "").trim();

  if (!targetVal) {
    throw new ApiError(400, "Please select an owner, employee, or group");
  }

  let targetUsers = [];
  if (targetVal === "ALL") {
    targetUsers = await User.find({ isActive: true }).lean();
  } else if (targetVal === "ALL_OWNERS") {
    targetUsers = await User.find({ isActive: true, role: ROLES.OWNER }).lean();
  } else if (targetVal === "ALL_EMPLOYEES") {
    targetUsers = await User.find({
      isActive: true,
      role: ROLES.EMPLOYEE,
    }).lean();
  } else {
    assertValidObjectId(targetVal, "target user ID");
    const user = await assertActiveUser(targetVal);
    targetUsers = [user.toObject ? user.toObject() : user];
  }

  if (targetUsers.length === 0) {
    throw new ApiError(404, "No active users found for selected target");
  }

  const existingBalances = await LeaveBalance.find({
    userId: { $in: targetUsers.map((u) => u._id) },
    year: y,
  }).lean();
  const existingByUser = new Map(
    existingBalances.map((b) => [String(b.userId), b])
  );

  for (const u of targetUsers) {
    const existing = existingByUser.get(String(u._id));
    if (existing && cleanTotal < (existing.usedLeaves || 0)) {
      throw new ApiError(
        400,
        `Total leaves (${cleanTotal}) cannot be less than already used leaves (${existing.usedLeaves}) for ${u.name}`
      );
    }
  }

  const previousTotalLeaves =
    targetUsers.length === 1
      ? existingByUser.get(String(targetUsers[0]._id))?.totalLeaves ?? null
      : null;

  const updatedRecords = [];
  for (const u of targetUsers) {
    const doc = await LeaveBalance.findOneAndUpdate(
      { userId: u._id, year: y },
      {
        $set: {
          totalLeaves: cleanTotal,
          isConfigured: true,
          updatedById: actor.id,
          updatedByName: actor.name,
        },
        $setOnInsert: {
          usedLeaves: 0,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    updatedRecords.push(formatBalance(doc, u));
  }

  return {
    year: y,
    totalLeaves: cleanTotal,
    previousTotalLeaves,
    count: updatedRecords.length,
    target: targetVal,
    records: updatedRecords,
  };
};
