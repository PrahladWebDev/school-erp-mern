'use strict';

const { todayKey, dayKey, DAY_MS } = require('./dates');

const GRACE_DAYS = 7;

/**
 * Where a school stands. No end date → never locks (every school created before
 * billing existed). After the end date there are 7 grace days, then it locks.
 */
const subscriptionState = (school) => {
  const end = school?.subscription?.endDate ? dayKey(school.subscription.endDate) : null;
  if (!end) return { endDate: null, daysLeft: null, status: 'active', locked: false };
  const daysLeft = Math.round((end - todayKey()) / DAY_MS);
  const status = daysLeft >= 0 ? (daysLeft <= 15 ? 'expiring' : 'active') : daysLeft >= -GRACE_DAYS ? 'grace' : 'expired';
  return { endDate: end, daysLeft, status, locked: status === 'expired', graceDays: GRACE_DAYS };
};

module.exports = { subscriptionState, GRACE_DAYS };
