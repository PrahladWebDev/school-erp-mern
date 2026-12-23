'use strict';

/**
 * Calendar-day helpers.
 *
 * Every "day" value (attendance, holidays, leave) is stored as UTC midnight of
 * the calendar date. That way the stored day never shifts, whatever timezone
 * the server runs in. "Today" is always worked out in Indian time.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const floorUTC = (ms) => new Date(Math.floor(ms / DAY_MS) * DAY_MS);

// 'YYYY-MM-DD', ISO string or Date → UTC midnight of that calendar day
const dayKey = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00.000Z`);
  const d = new Date(value);
  if (isNaN(d)) return null;
  if (d.getTime() % DAY_MS === 0) return d;      // already a day value
  return floorUTC(d.getTime() + IST_OFFSET_MS);  // a real moment → its Indian date
};

const todayKey = () => floorUTC(Date.now() + IST_OFFSET_MS);
const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY_MS);
const dayString = (d) => new Date(d).toISOString().slice(0, 10);

// 'YYYY-MM' → { start, end } (end is exclusive), both as day values
const monthRange = (month) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return null;
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
};

// Range of real moments (payments, createdAt) for Indian calendar days, end inclusive
const istMomentRange = (from, to) => {
  const range = {};
  if (from) range.$gte = new Date(dayKey(from).getTime() - IST_OFFSET_MS);
  if (to) range.$lt = new Date(addDays(dayKey(to), 1).getTime() - IST_OFFSET_MS);
  return range;
};

const weekdayName = (d) =>
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(d).getUTCDay()];

const fmtDay = (d) => d
  ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '-';
const fmtMoment = (d) => d
  ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  : '-';

// '2026-2027' + start month 4 → { start: 1 Apr 2026, end: 1 Apr 2027 (exclusive) }
const sessionRange = (academicYear, startMonth = 4) => {
  const y = parseInt(academicYear, 10);
  if (!y) return null;
  return { start: new Date(Date.UTC(y, startMonth - 1, 1)), end: new Date(Date.UTC(y + 1, startMonth - 1, 1)) };
};

module.exports = {
  DAY_MS, dayKey, todayKey, addDays, dayString, monthRange, istMomentRange,
  weekdayName, fmtDay, fmtMoment, sessionRange
};
