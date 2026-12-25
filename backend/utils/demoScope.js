'use strict';

const User = require('../models/global/User');

// Demo schools are the ones whose logins were made by the seeder
const demoSchoolIds = async () => (await User.distinct('schoolId', { isDemo: true })).filter(Boolean);

/**
 * The demo super admin's password is public. On every super admin page it gets
 * only the demo schools: req.demoIds holds them. For the real super admin it
 * stays undefined and nothing is limited.
 */
const limitDemoAdmin = async (req, res, next) => {
  try {
    if (req.user.isDemo) req.demoIds = await demoSchoolIds();
    next();
  } catch (err) { next(err); }
};

// Adds the limit to a filter. `field` is where the school's id is stored.
const within = (req, filter = {}, field = '_id') => (req.demoIds ? { $and: [filter, { [field]: { $in: req.demoIds } }] } : filter);

module.exports = { demoSchoolIds, limitDemoAdmin, within };
