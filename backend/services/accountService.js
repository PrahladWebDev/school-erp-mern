'use strict';

const User = require('../models/global/User');
const { genPassword, fullName } = require('../utils/helpers');
const { logger } = require('../utils/logger');

const domain = (school) => `${school.schoolCode.toLowerCase()}.school`;

const createStudentAccount = async (school, student) => {
  const password = genPassword('Student');
  const email = (student.email || `${student.admissionNumber}@${domain(school)}`).toLowerCase();
  const user = await User.create({
    name: fullName(student), email,
    mobile: student.mobileNumber || undefined,
    password, role: 'student', mustChangePassword: true,
    schoolId: school._id, schoolCode: school.schoolCode,
    profileId: String(student._id), profileType: 'Student'
  });
  return { user, credentials: { role: 'student', name: fullName(student), email, password } };
};

/**
 * Give every guardian of a student a parent login, re-using the existing login
 * when a sibling is already in the school. Sets guardian.userId, which is what
 * the parent portal and parent notifications depend on.
 */
const linkGuardians = async (school, student) => {
  const credentials = [];
  const problems = [];
  for (const g of student.guardians || []) {
    if (g.userId || (!g.mobile && !g.email)) continue;
    const match = [];
    if (g.email) match.push({ email: g.email });
    if (g.mobile) match.push({ mobile: g.mobile });
    let user = await User.findOne({ schoolId: school._id, role: 'parent', $or: match });
    if (user) {
      if (!user.isActive) await User.updateOne({ _id: user._id }, { isActive: true });
    } else {
      const password = genPassword('Parent');
      const email = (g.email || `parent.${g.mobile}@${domain(school)}`).toLowerCase();
      try {
        user = await User.create({
          name: g.name || 'Parent', email, mobile: g.mobile || undefined,
          password, role: 'parent', mustChangePassword: true,
          schoolId: school._id, schoolCode: school.schoolCode,
          profileId: String(student._id), profileType: 'Parent'
        });
        credentials.push({ role: 'parent', name: g.name, relation: g.relation, email, password });
      } catch (err) {
        logger.warn(`Parent account failed (${email}): ${err.message}`);
        problems.push(`No login was created for ${g.name}: ${err.code === 11000 ? `${email} is already used by another account` : err.message}`);
        continue;
      }
    }
    g.userId = user._id;
  }
  await student.save();
  return { credentials, problems };
};

/**
 * Turn logins on or off when a student leaves or comes back. A parent stays
 * active while any other child is still studying.
 */
const setStudentAccess = async (tenantDb, student, active) => {
  await User.updateMany({ profileId: String(student._id), role: 'student' }, { isActive: active });
  for (const g of student.guardians || []) {
    if (!g.userId) continue;
    const other = active || await tenantDb.Student.exists({
      _id: { $ne: student._id }, status: 'active', 'guardians.userId': g.userId
    });
    await User.updateOne({ _id: g.userId, role: 'parent' }, { isActive: !!other });
  }
};

module.exports = { createStudentAccount, linkGuardians, setStudentAccess };
