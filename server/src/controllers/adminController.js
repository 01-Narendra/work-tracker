import mongoose from 'mongoose';
import Update from '../models/Update.js';
import User from '../models/User.js';
import WeeklyPlan from '../models/WeeklyPlan.js';
import { streamExcelExport } from '../services/excelService.js';
import { formatFilenameTimestamp, formatHoursWorked, getWeekRange } from '../utils/time.js';
import {
  createNewUser,
  resetUserPassword,
  updateUserDetails,
} from '../services/userService.js';
import {
  isCurrentWeekUpdatesAllowed,
  setCurrentWeekUpdatesAllowed,
} from '../services/settingService.js';

/**
 * Returns visible users and their IDs based on the caller's role.
 * Super Admin: sees all employees (and admins).
 * Plain Admin: sees ONLY their assigned team members (strictly excluding the admin themselves).
 */
async function getVisibleEmployees(reqUser) {
  const isSuperAdmin = reqUser.role === 'superadmin';

  if (isSuperAdmin) {
    const visibleUsers = await User.find({ role: { $in: ['employee', 'admin'] } })
      .select('_id name username hiddenFromAdmin active assignedAdmins role')
      .lean();
    return {
      isSuperAdmin: true,
      visibleUsers,
      visibleUserIds: visibleUsers.map((u) => u._id),
    };
  }

  // Plain Admin
  let adminId = reqUser.userId || reqUser._id;
  if (!mongoose.Types.ObjectId.isValid(adminId)) {
    const found = await User.findOne({ username: reqUser.username }).select('_id');
    adminId = found?._id;
  }

  const adminObjId = mongoose.Types.ObjectId.isValid(adminId)
    ? new mongoose.Types.ObjectId(adminId)
    : null;

  // Find all users assigned to this specific admin (strictly their team members, excluding the admin)
  const query = {
    role: { $in: ['employee', 'admin'] },
    assignedAdmins: adminObjId || adminId,
  };
  if (adminObjId) {
    query._id = { $ne: adminObjId };
  }

  const assignedUsers = await User.find(query)
    .select('_id name username hiddenFromAdmin active assignedAdmins role')
    .lean();

  const adminIdStr = adminObjId ? adminObjId.toString() : String(adminId);
  const visibleUsers = assignedUsers.filter((u) => u._id.toString() !== adminIdStr);

  return {
    isSuperAdmin: false,
    visibleUsers,
    visibleUserIds: visibleUsers.map((u) => u._id),
  };
}

/**
 * Builds the MongoDB query respecting the role visibility and incoming filters.
 */
async function buildUpdatesQuery(reqUser, queryParams) {
  const { from, to, name, status } = queryParams;
  const { visibleUsers, visibleUserIds } = await getVisibleEmployees(reqUser);

  const filter = {
    userId: { $in: visibleUserIds },
  };

  // Date range filter
  if (from && to) {
    filter.date = { $gte: String(from).slice(0, 10), $lte: String(to).slice(0, 10) };
  } else if (from) {
    filter.date = { $gte: String(from).slice(0, 10) };
  } else if (to) {
    filter.date = { $lte: String(to).slice(0, 10) };
  }

  // Employee filter: must match a visible employee
  if (name) {
    const cleanName = String(name).trim().toLowerCase();
    const matched = visibleUsers.find((u) => u.name.toLowerCase() === cleanName);
    if (matched) {
      filter.userId = matched._id;
    } else {
      // If user filtered for a name not visible to them, return no results
      filter.userId = new mongoose.Types.ObjectId();
    }
  }

  // Status filter
  if (status) {
    filter.status = String(status).trim();
  }

  return { filter, visibleUsers, visibleUserIds };
}

export const getUpdates = async (req, res) => {
  const { filter, visibleUsers, visibleUserIds } = await buildUpdatesQuery(req.user, req.query);

  const rawRows = await Update.find(filter).sort({ date: -1, employeeName: 1 }).lean();

  const planQuery = { userId: { $in: visibleUserIds } };
  if (req.query.from) {
    planQuery.endDate = { $gte: String(req.query.from).slice(0, 10) };
  }
  if (req.query.to) {
    planQuery.startDate = { $lte: String(req.query.to).slice(0, 10) };
  }
  const plans = await WeeklyPlan.find(planQuery).sort({ updatedAt: -1, startDate: -1 }).lean();
  const plansByUser = new Map();
  for (const p of plans) {
    const uid = p.userId.toString();
    if (!plansByUser.has(uid)) plansByUser.set(uid, []);
    plansByUser.get(uid).push(p);
  }

  // Summary counts query: matches the same filters EXCEPT status so user can see counts per status
  const countFilter = { ...filter };
  delete countFilter.status;

  const countsAgg = await Update.aggregate([
    { $match: countFilter },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = { Present: 0, Partial: 0, Absent: 0, Leave: 0 };
  countsAgg.forEach((item) => {
    if (counts[item._id] !== undefined) counts[item._id] = item.count;
  });

  // Employee filter list: only visible employees!
  const employees = visibleUsers.map((u) => u.name).sort();

  const rows = rawRows.map((r) => {
    const week = getWeekRange(r.date);
    const userPlans = plansByUser.get(r.userId?.toString() || '') || [];
    const matchedPlan =
      userPlans.find((p) => p.startDate <= r.date && p.endDate >= r.date) ||
      userPlans.find((p) => p.startDate === week.monday);

    return {
      ...r,
      name: r.employeeName,
      morning: r.morningUpdate,
      evening: r.eveningUpdate,
      hoursWorked: r.hoursWorked ? formatHoursWorked(r.hoursWorked) : '',
      workMode:
        r.workMode && ['WFO', 'WFH', 'Leave'].includes(r.workMode)
          ? r.workMode
          : r.status === 'Leave'
          ? 'Leave'
          : 'WFO',
      weekStart: week.monday,
      weekEnd: week.friday,
      weeklyWork: r.weeklyWork || matchedPlan?.weeklyWork || '',
      weeklyTargetStatus: r.weeklyTargetStatus || matchedPlan?.targetStatus || '',
      weeklyTargetReason: r.weeklyTargetReason || matchedPlan?.targetStatusReason || '',
    };
  });

  const userById = new Map(visibleUsers.map((u) => [u._id.toString(), u]));
  const isSingleUserFilter = mongoose.Types.ObjectId.isValid(filter.userId);
  const filteredPlans = isSingleUserFilter
    ? plans.filter((p) => p.userId.toString() === filter.userId.toString())
    : plans;

  const weeklyPlans = filteredPlans
    .map((p) => ({
      _id: p._id,
      name: userById.get(p.userId.toString())?.name || p.employeeName,
      startDate: p.startDate,
      endDate: p.endDate,
      weeklyWork: p.weeklyWork || '',
      targetStatus: p.targetStatus || '',
      targetStatusReason: p.targetStatusReason || '',
      updatedAt: p.updatedAtStr || '',
    }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name));

  const allowCurrentWeekUpdates = await isCurrentWeekUpdatesAllowed();

  res.json({ rows, counts, employees, weeklyPlans, allowCurrentWeekUpdates });
};

export const downloadExcel = async (req, res) => {
  const { filter } = await buildUpdatesQuery(req.user, req.query);

  const cursor = Update.find(filter).sort({ date: -1, employeeName: 1 }).cursor();

  await streamExcelExport({
    res,
    filename: `work_updates_${formatFilenameTimestamp()}.xlsx`,
    cursor,
  });
};

export const getUsers = async (_req, res) => {
  const allUsers = await User.find({})
    .populate('assignedAdmins', '_id name username')
    .sort({ role: 1, name: 1 })
    .lean();

  const admins = allUsers
    .filter((u) => u.role === 'admin' && u.active !== false)
    .map((u) => ({
      _id: u._id.toString(),
      name: u.name,
      username: u.username,
    }));

  const users = allUsers.map((u) => ({
    _id: u._id.toString(),
    name: u.name,
    username: u.username,
    role: u.role,
    hiddenFromAdmin: Boolean(u.hiddenFromAdmin),
    assignedAdmins: Array.isArray(u.assignedAdmins)
      ? u.assignedAdmins.map((a) => ({
          _id: (a._id || a).toString(),
          name: a.name || '',
          username: a.username || '',
        }))
      : [],
    mustChangePassword: Boolean(u.mustChangePassword),
    active: u.active !== false,
    createdAt: u.createdAt || '',
  }));

  res.json({ users, admins });
};

export const createUser = async (req, res) => {
  const { name, username, role, hiddenFromAdmin, assignedAdmins } = req.body || {};
  try {
    const user = await createNewUser({ name, username, role, hiddenFromAdmin, assignedAdmins });
    res.status(201).json({ user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

export const resetPassword = async (req, res) => {
  const { username } = req.body || {};
  try {
    const u = await resetUserPassword(username);
    res.json({
      ok: true,
      message: `Password for "${u.name}" (${u.username}) has been reset to sci12345. They will be required to change it on next login.`,
    });
  } catch (err) {
    res.status(err.message === 'User not found.' ? 404 : 400).json({ error: err.message });
  }
};

export const updateUser = async (req, res) => {
  const targetUsername = req.params.username;
  const { role, hiddenFromAdmin, name, active, assignedAdmins } = req.body || {};
  try {
    const user = await updateUserDetails(targetUsername, {
      role,
      hiddenFromAdmin,
      name,
      active,
      assignedAdmins,
    });
    res.json({ user });
  } catch (err) {
    res.status(err.message === 'User not found.' ? 404 : 400).json({ error: err.message });
  }
};

export const getSystemSettings = async (_req, res) => {
  const allowCurrentWeekUpdates = await isCurrentWeekUpdatesAllowed();
  res.json({ allowCurrentWeekUpdates });
};

export const toggleCurrentWeekUpdates = async (req, res) => {
  const current = await isCurrentWeekUpdatesAllowed();
  const nextVal = req.body?.allowed !== undefined ? Boolean(req.body.allowed) : !current;
  const updated = await setCurrentWeekUpdatesAllowed(nextVal, req.user?.username || 'superadmin');

  res.json({
    ok: true,
    allowCurrentWeekUpdates: updated,
    message: updated
      ? 'Current week updates enabled. Employees and Admins can now add or update their check-in, check-out, and updates for any day of the current week.'
      : 'Current week updates disabled. Morning (8:00 AM - 12:00 PM) and evening (5:00 PM - 11:00 PM) window restrictions restored.',
  });
};
