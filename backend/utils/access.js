'use strict';

const AppError = require('./AppError');

const ADMIN_ROLES = ['super_admin', 'school_admin'];
const STAFF_ROLES = [...ADMIN_ROLES, 'teacher'];
// Office staff: each opens only the areas its own routes allow
const OFFICE_ROLES = ['accountant', 'librarian', 'receptionist', 'transport_manager'];
const isAdmin = (user) => ADMIN_ROLES.includes(user?.role);
const isStaff = (user) => STAFF_ROLES.includes(user?.role);

// Student ids a student/parent login may see. Staff → null (no restriction).
const ownStudentIds = async (req) => {
  if (isStaff(req.user)) return null;
  if (req.user.role === 'student') return req.user.profileId ? [String(req.user.profileId)] : [];
  if (req.user.role === 'parent') {
    const children = await req.tenantDb.Student.find({ 'guardians.userId': req.user._id }).select('_id').lean();
    return children.map(c => String(c._id));
  }
  return [];
};

// `alsoAllow`: office roles that may read any student's record of this kind
const assertStudentAccess = async (req, studentId, alsoAllow = []) => {
  if (alsoAllow.includes(req.user.role)) return;
  const ids = await ownStudentIds(req);
  if (ids && !ids.includes(String(studentId))) {
    throw new AppError('You can only view your own records.', 403);
  }
};

// Route guard: :studentId (or the named param) must belong to the logged-in student/parent
const ownStudentOnly = (param = 'studentId') => async (req, res, next) => {
  try { await assertStudentAccess(req, req.params[param]); next(); } catch (err) { next(err); }
};

module.exports = { OFFICE_ROLES, ADMIN_ROLES, STAFF_ROLES, isAdmin, isStaff, ownStudentIds, assertStudentAccess, ownStudentOnly };
