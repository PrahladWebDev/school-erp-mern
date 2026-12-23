'use strict';

const User = require('../models/global/User');
const School = require('../models/global/School');
const { PASSWORDS } = require('../utils/demoData');

// Logins for the login page. Only accounts made by the demo seeder are ever
// listed, so real users stay private.
const demoLogins = async (req, res, next) => {
  try {
    if (process.env.SEED_DEMO === 'false') return res.json({ success: true, data: { schools: [], logins: [] } });
    const [users, schools] = await Promise.all([
      User.find({ isDemo: true, isActive: true }).select('name email role schoolId avatar').sort({ createdAt: 1 }).lean(),
      School.find().select('name').sort({ createdAt: 1 }).lean()
    ]);
    const ids = new Set(users.map(u => String(u.schoolId)));
    res.json({
      success: true,
      data: {
        schools: schools.filter(s => ids.has(String(s._id))),
        logins: users.map(u => ({ name: u.name, email: u.email, role: u.role, schoolId: u.schoolId || null, photo: u.avatar?.url, password: PASSWORDS[u.role] }))
      }
    });
  } catch (err) { next(err); }
};

module.exports = { demoLogins };
