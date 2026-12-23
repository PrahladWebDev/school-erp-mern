'use strict';

// Logins for office staff: accountant, librarian, receptionist, transport manager
const User = require('../models/global/User');
const AppError = require('../utils/AppError');
const { OFFICE_ROLES } = require('../utils/access');
const { genPassword } = require('../utils/helpers');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };
// Always limited to this school and to office roles, so no other account can be touched here
const scope = (req) => ({ _id: req.params.id, schoolId: req.school._id, role: { $in: OFFICE_ROLES } });
const out = (u) => ({ _id: u._id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, isActive: u.isActive, lastLogin: u.lastLogin });

const checkRole = (role) => { if (!OFFICE_ROLES.includes(role)) throw new AppError('Select a staff role', 400); };

const list = wrap(async (req, res) => {
  const users = await User.find({ schoolId: req.school._id, role: { $in: OFFICE_ROLES } }).sort({ isActive: -1, name: 1 }).lean();
  res.json({ success: true, data: { users: users.map(out) } });
});

const create = wrap(async (req, res) => {
  const { name, email, mobile, role } = req.body;
  checkRole(role);
  if (!name?.trim() || !email?.trim()) throw new AppError('Name and email are required', 400);
  const password = genPassword('Staff');
  const user = await User.create({
    name, email, mobile: mobile || undefined, role, password, mustChangePassword: true,
    schoolId: req.school._id, schoolCode: req.school.schoolCode
  });
  res.status(201).json({ success: true, message: 'Staff login created', data: { user: out(user), credentials: { name: user.name, role, email: user.email, password } } });
});

const update = wrap(async (req, res) => {
  const user = await User.findOne(scope(req));
  if (!user) throw new AppError('Staff login not found', 404);
  const { name, mobile, role, isActive } = req.body;
  if (role !== undefined) { checkRole(role); user.role = role; }
  if (name?.trim()) user.name = name;
  if (mobile !== undefined) user.mobile = mobile || undefined;
  if (isActive !== undefined) user.isActive = !!isActive;
  await user.save();
  res.json({ success: true, message: 'Staff login updated', data: { user: out(user) } });
});

const resetPassword = wrap(async (req, res) => {
  const user = await User.findOne(scope(req));
  if (!user) throw new AppError('Staff login not found', 404);
  const password = genPassword('Staff');
  user.password = password;
  user.mustChangePassword = true;
  await user.save();
  res.json({ success: true, message: 'Password reset', data: { credentials: { name: user.name, role: user.role, email: user.email, password } } });
});

module.exports = { list, create, update, resetPassword };
