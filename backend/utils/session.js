'use strict';

/**
 * Looking at an old session.
 *
 * The school admin's browser sends x-session: 2025-2026 on every request.
 * For that request only, the school's current year becomes the old year, so
 * every page reads that year. Nothing can be changed, except taking old dues.
 * Everybody else always works in the current session.
 */
const AppError = require('./AppError');
const { sessionRange } = require('./dates');

const ALLOWED = [
  /^\/api\/fees\/collect$/, /^\/api\/fees\/[a-f\d]{24}\/collect$/, /^\/api\/fees\/reminders$/,
  /^\/api\/notifications\/(mark-all-read|[a-f\d]{24}\/read)$/
];

const applySession = (req) => {
  const year = req.headers['x-session'];
  const current = req.school?.currentAcademicYear;
  if (!year || !current || req.user.role !== 'school_admin' || year === current) return;
  if (!/^\d{4}-\d{4}$/.test(year) || year > current) throw new AppError('This session cannot be opened', 400);
  if (req.method !== 'GET' && !ALLOWED.some(rx => rx.test(req.originalUrl.split('?')[0]))) {
    throw new AppError(`You are viewing the old session ${year}, which is view only. Go back to ${current} to make changes.`, 403);
  }
  req.oldSession = year;
  // The school object is loaded fresh for each request, so this changes nothing for others
  req.school = { ...req.school, currentAcademicYear: year, realAcademicYear: current };
};

// ─── Students of a past year ──────────────────────────────────────────────────
// A promoted student keeps one line per year in promotionHistory. Moves inside
// the same year (from = to) are skipped: the last class of the year counts.
const membersOf = (year, { classId, section } = {}) => {
  const now = { academicYear: year };
  const then = { fromAcademicYear: year, toAcademicYear: { $ne: year } };
  if (classId) { now.class = classId; then.fromClass = classId; }
  if (section) { now.section = section.toUpperCase(); then.fromSection = now.section; }
  return { $or: [now, { promotionHistory: { $elemMatch: then } }] };
};

// The same student, with the class, section and roll number of that year
const asOfYear = (student, year) => {
  const s = student.toObject ? student.toObject() : student;
  if (s.academicYear === year) return s;
  const h = (s.promotionHistory || []).filter(p => p.fromAcademicYear === year && p.toAcademicYear !== year).pop();
  if (!h) return s;
  return { ...s, class: { _id: h.fromClass, name: h.fromClassName }, section: h.fromSection, rollNumber: h.fromRollNumber || '', academicYear: year };
};

// ─── Dashboard of an old session ──────────────────────────────────────────────
const round = (n) => Math.round(n * 100) / 100;
const sessionSummary = async (req) => {
  const { Student, Class, FeePayment, Attendance, Exam, Result, Expense } = req.tenantDb;
  const year = req.oldSession;
  const range = sessionRange(year, req.school.academicStartMonth);
  const [students, classes, fees, attendance, exams, results, expenses] = await Promise.all([
    Student.find(membersOf(year)).select('class section academicYear promotionHistory admissionDate').lean(),
    Class.find({ academicYear: year }).sort({ order: 1, numericName: 1 }).select('name').lean(),
    FeePayment.aggregate([{ $match: { academicYear: year } }, { $group: { _id: '$classId', collected: { $sum: '$paidAmount' }, due: { $sum: '$dueAmount' } } }]),
    Attendance.aggregate([
      { $match: { academicYear: year } }, { $unwind: '$records' },
      { $group: { _id: '$classId', total: { $sum: 1 }, present: { $sum: { $cond: [{ $in: ['$records.status', ['present', 'late']] }, 1, 0] } } } }
    ]),
    Exam.countDocuments({ academicYear: year, status: { $ne: 'cancelled' } }),
    Result.aggregate([
      { $match: { academicYear: year, result: { $in: ['pass', 'fail'] } } },
      { $group: { _id: '$classId', total: { $sum: 1 }, pass: { $sum: { $cond: [{ $eq: ['$result', 'pass'] }, 1, 0] } } } }
    ]),
    Expense.aggregate([{ $match: { academicYear: year } }, { $group: { _id: null, total: { $sum: '$amount' } } }])
  ]);
  const count = {};
  students.forEach(s => { const c = String(asOfYear(s, year).class?._id || s.class); count[c] = (count[c] || 0) + 1; });
  const by = (rows) => new Map(rows.map(r => [String(r._id), r]));
  const [f, a, r] = [fees, attendance, results].map(by);
  const sum = (rows, k) => round(rows.reduce((t, x) => t + (x[k] || 0), 0));
  const pct = (x, y) => (y ? round(x / y * 100) : null);
  return {
    year, students: students.length,
    newAdmissions: students.filter(s => range && s.admissionDate >= range.start && s.admissionDate < range.end).length,
    collected: sum(fees, 'collected'), due: sum(fees, 'due'), expenses: round(expenses[0]?.total || 0), exams,
    attendance: pct(sum(attendance, 'present'), sum(attendance, 'total')), passed: pct(sum(results, 'pass'), sum(results, 'total')),
    classes: classes.map(c => {
      const id = String(c._id);
      return { _id: c._id, name: c.name, students: count[id] || 0, collected: round(f.get(id)?.collected || 0), due: round(f.get(id)?.due || 0), attendance: pct(a.get(id)?.present, a.get(id)?.total), passed: pct(r.get(id)?.pass, r.get(id)?.total) };
    })
  };
};

// Every session that has data, newest first
const listSessions = async (req) => {
  const { Class, FeePayment, Attendance } = req.tenantDb;
  const current = req.school.realAcademicYear || req.school.currentAcademicYear;
  const years = (await Promise.all([Class, FeePayment, Attendance].map(m => m.distinct('academicYear')))).flat();
  return { current, sessions: [...new Set([current, ...years])].filter(y => /^\d{4}-\d{4}$/.test(y) && y <= current).sort().reverse() };
};

module.exports = { applySession, membersOf, asOfYear, sessionSummary, listSessions };
