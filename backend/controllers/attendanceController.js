'use strict';

const { asOfYear } = require('../utils/session');
const mongoose = require('mongoose');
const { markByCode } = require('../services/scanService');
const AppError = require('../utils/AppError');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const { assertStudentAccess } = require('../utils/access');
const { round2, fullName } = require('../utils/helpers');
const { dayKey, todayKey, dayString, monthRange, fmtDay, addDays } = require('../utils/dates');

const holidayOn = (tenantDb, day) =>
  tenantDb.CalendarEvent.findOne({ type: 'holiday', startDate: { $lte: day }, endDate: { $gte: day } }).lean();

const checkDay = async (tenantDb, date) => {
  const day = dayKey(date);
  if (!day) throw new AppError('Invalid date', 400);
  if (day > todayKey()) throw new AppError('Attendance cannot be marked for a future date', 400);
  const holiday = await holidayOn(tenantDb, day);
  if (holiday) throw new AppError(`${fmtDay(day)} is a holiday: ${holiday.title}`, 400);
  return day;
};

// Applicants with an approved leave covering this day
const onLeave = (tenantDb, applicantType, day) => tenantDb.Leave.distinct('applicantId', {
  applicantType, status: 'approved', fromDate: { $lt: addDays(day, 1) }, toDate: { $gte: day }
});

const count = (list) => {
  const c = { present: 0, absent: 0, late: 0, leave: 0 };
  list.forEach(s => { if (c[s] !== undefined) c[s]++; });
  c.total = c.present + c.absent + c.late + c.leave;
  c.percentage = c.total ? round2((c.present + c.late) / c.total * 100) : 0;
  return c;
};

// ─── @POST /api/attendance ────────────────────────────────────────────────────
// Saved per section, so marking "All Sections" and marking section A later
// update the same register instead of counting the day twice.
const markAttendance = async (req, res, next) => {
  try {
    const { Attendance, Student } = req.tenantDb;
    const { classId, academicYear, records } = req.body;
    const day = await checkDay(req.tenantDb, req.body.date);

    const students = await Student.find({ _id: { $in: records.map(r => r.studentId) }, class: classId }).select('section').lean();
    const sectionOf = new Map(students.map(s => [String(s._id), (s.section || '').toUpperCase()]));
    if (records.some(r => !sectionOf.has(r.studentId))) return next(new AppError('Some students are not in this class', 400));

    const groups = {};
    records.forEach(r => { (groups[sectionOf.get(r.studentId)] ||= []).push(r); });

    const saved = [];
    const newlyAbsent = [];
    for (const [section, list] of Object.entries(groups)) {
      const key = { classId, date: day, section: section || { $in: [null, ''] } };
      const before = await Attendance.findOne(key).lean();
      const wasAbsent = new Set((before?.records || []).filter(r => r.status === 'absent').map(r => String(r.studentId)));
      list.filter(r => r.status === 'absent' && !wasAbsent.has(r.studentId)).forEach(r => newlyAbsent.push(r.studentId));

      // Keep entries for students who were not on this list
      const sent = new Set(list.map(r => r.studentId));
      const kept = (before?.records || []).filter(r => !sent.has(String(r.studentId)));
      const set = {
        classId, date: day, academicYear, records: [...kept, ...list], ...(section && { section }),
        markedBy: req.user.profileId || req.user._id, markedByName: req.user.name, markedByRole: req.user.role, markedAt: new Date()
      };
      saved.push(before
        ? await Attendance.findByIdAndUpdate(before._id, { $set: set }, { new: true, runValidators: true })
        : await Attendance.create(set));
    }

    if (newlyAbsent.length) {
      const recipientIds = await resolveStudentRecipients(req.tenantDb, newlyAbsent, { students: false, guardians: true });
      await notify(req.tenantDb, {
        title: 'Attendance: Absent', message: `Your ward was marked absent on ${fmtDay(day)}.`,
        type: 'attendance', recipientIds, relatedId: saved[0]._id,
        createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }

    res.status(201).json({ success: true, message: 'Attendance marked successfully', data: { attendance: saved[0], registers: saved.length } });
  } catch (err) { next(err); }
};

// ─── @GET /api/attendance (staff) ─────────────────────────────────────────────
const getAttendance = async (req, res, next) => {
  try {
    const { Attendance } = req.tenantDb;
    const { classId, section, date, academicYear } = req.query;
    const filter = {};
    if (classId) filter.classId = classId;
    if (section) filter.section = section.toUpperCase();
    if (academicYear) filter.academicYear = academicYear;
    const day = date ? dayKey(date) : null;
    if (day) filter.date = day;

    const attendance = await Attendance.find(filter)
      .populate('classId', 'name')
      .populate('records.studentId', 'firstName lastName admissionNumber rollNumber photo')
      .sort({ date: -1 }).limit(100).lean();

    const [holiday, leaveIds] = day
      ? await Promise.all([holidayOn(req.tenantDb, day), onLeave(req.tenantDb, 'student', day)])
      : [null, []];
    res.json({ success: true, data: { attendance, holiday: holiday?.title || null, onLeave: leaveIds } });
  } catch (err) { next(err); }
};

// ─── @GET /api/attendance/student/:studentId ──────────────────────────────────
const getStudentAttendance = async (req, res, next) => {
  try {
    const { Attendance } = req.tenantDb;
    const { studentId } = req.params;
    if (!mongoose.isValidObjectId(studentId)) return next(new AppError('Invalid student', 400));
    await assertStudentAccess(req, studentId);

    const { academicYear, month, startDate, endDate } = req.query;
    const match = { 'records.studentId': studentId };
    if (academicYear) match.academicYear = academicYear;
    const range = month && monthRange(month);
    if (range) match.date = { $gte: range.start, $lt: range.end };
    else if (startDate || endDate) {
      match.date = { ...(startDate && { $gte: dayKey(startDate) }), ...(endDate && { $lte: dayKey(endDate) }) };
    }

    const rows = await Attendance.find(match).sort({ date: -1 }).lean();
    const attendance = rows.map(a => {
      const r = a.records.find(x => String(x.studentId) === studentId);
      return { date: a.date, status: r.status, remarks: r.remarks, classId: a.classId };
    });
    res.json({ success: true, data: { attendance, summary: count(attendance.map(a => a.status)) } });
  } catch (err) { next(err); }
};

// ─── Monthly register (used by the report page and the PDF) ───────────────────
const buildMonthly = async (tenantDb, { classId, section, month }) => {
  const { Attendance, Student } = tenantDb;
  const range = monthRange(month);
  if (!classId || !range) throw new AppError('classId and month (YYYY-MM) are required', 400);
  const sec = section ? { section: section.toUpperCase() } : {};

  const [registers, students] = await Promise.all([
    Attendance.find({ classId, ...sec, date: { $gte: range.start, $lt: range.end } }).sort({ date: 1 }).lean(),
    Student.find({ class: classId, ...sec, status: 'active' }).select('firstName lastName admissionNumber rollNumber section').lean()
  ]);

  const rows = new Map(students.map(s => [String(s._id), { student: s, records: {} }]));
  // Students who were marked that month but have since left or moved up
  const gone = {};
  registers.forEach(a => a.records.forEach(r => { if (!rows.has(String(r.studentId))) gone[r.studentId] = a.section; }));
  const cls = Object.keys(gone).length && await tenantDb.Class.findById(classId).lean();
  if (cls) {
    (await Student.find({ _id: { $in: Object.keys(gone) } }).select('firstName lastName admissionNumber rollNumber section class academicYear promotionHistory').lean()).forEach(s => {
      const { promotionHistory, ...then } = asOfYear(s, cls.academicYear);
      rows.set(String(s._id), { student: { ...then, section: gone[s._id] }, records: {} });
    });
  }
  const dates = [...new Set(registers.map(a => dayString(a.date)))];
  registers.forEach(a => a.records.forEach(r => {
    const row = rows.get(String(r.studentId));
    if (row) row.records[dayString(a.date)] = r.status;
  }));
  // The percentage uses the days marked for that student, so someone who joined mid-month is not penalised
  const report = [...rows.values()].map(r => ({ ...r, ...count(Object.values(r.records)) }));
  report.sort((a, b) => (a.student.section || '').localeCompare(b.student.section || '') ||
    (parseInt(a.student.rollNumber, 10) || 9999) - (parseInt(b.student.rollNumber, 10) || 9999) ||
    a.student.firstName.localeCompare(b.student.firstName));
  return { report, dates, workingDays: dates.length, month };
};

const getMonthlyReport = async (req, res, next) => {
  try { res.json({ success: true, data: await buildMonthly(req.tenantDb, req.query) }); } catch (err) { next(err); }
};

// ─── @GET /api/attendance/today-summary ──────────────────────────────────────
const getTodaySummary = async (req, res, next) => {
  try {
    const date = todayKey();
    const registers = await req.tenantDb.Attendance.find({ date }).lean();
    const c = count(registers.flatMap(r => r.records.map(s => s.status)));
    res.json({
      success: true,
      data: {
        date, classesMarked: registers.length,
        totalPresent: c.present, totalAbsent: c.absent, totalLate: c.late, totalLeave: c.leave,
        total: c.total, attendancePercentage: c.percentage
      }
    });
  } catch (err) { next(err); }
};

// ─── STAFF ATTENDANCE ─────────────────────────────────────────────────────────
const STAFF_STATUS = ['present', 'absent', 'late', 'leave', 'half_day'];

const saveStaff = async (req, day, r) => {
  const { TeacherAttendance } = req.tenantDb;
  if (!mongoose.isValidObjectId(r.teacherId) || !STAFF_STATUS.includes(r.status)) throw new AppError('Invalid staff attendance entry', 400);
  return TeacherAttendance.findOneAndUpdate(
    { teacherId: r.teacherId, date: day },
    { $set: { status: r.status, checkIn: r.checkIn, checkOut: r.checkOut, leaveType: r.leaveType, remarks: r.remarks, markedBy: req.user._id } },
    { upsert: true, new: true, runValidators: true }
  );
};

// Accepts one entry { teacherId, status, date } or many { date, records: [...] }
const markTeacherAttendance = async (req, res, next) => {
  try {
    const day = await checkDay(req.tenantDb, req.body.date);
    const records = Array.isArray(req.body.records) ? req.body.records : [req.body];
    const saved = [];
    for (const r of records) saved.push(await saveStaff(req, day, r));
    res.json({ success: true, message: `Attendance saved for ${saved.length} staff`, data: { attendance: saved[0], count: saved.length } });
  } catch (err) { next(err); }
};

const getTeacherAttendance = async (req, res, next) => {
  try {
    const { TeacherAttendance, Teacher } = req.tenantDb;
    const day = dayKey(req.query.date || todayKey());
    if (!day) return next(new AppError('Invalid date', 400));
    const [teachers, rows, leaveIds, holiday] = await Promise.all([
      Teacher.find({ status: { $in: ['active', 'on_leave'] } }).select('firstName lastName employeeId designation photo').sort({ firstName: 1 }).lean(),
      TeacherAttendance.find({ date: day }).lean(),
      onLeave(req.tenantDb, 'teacher', day),
      holidayOn(req.tenantDb, day)
    ]);
    const byId = new Map(rows.map(r => [String(r.teacherId), r]));
    const leave = new Set(leaveIds.map(String));
    res.json({
      success: true,
      data: {
        date: dayString(day), holiday: holiday?.title || null, marked: rows.length > 0,
        staff: teachers.map(t => {
          const r = byId.get(String(t._id));
          return {
            teacherId: t._id, name: fullName(t), employeeId: t.employeeId, designation: t.designation, photo: t.photo,
            status: r?.status || (leave.has(String(t._id)) ? 'leave' : null),
            checkIn: r?.checkIn || '', checkOut: r?.checkOut || '', remarks: r?.remarks || ''
          };
        })
      }
    });
  } catch (err) { next(err); }
};

// ─── CARD SCAN ────────────────────────────────────────────────────────────────
const scan = async (req, res, next) => {
  try {
    const result = await markByCode({
      tenantDb: req.tenantDb, school: req.school, code: req.body.code,
      by: { id: req.user.profileId || req.user._id, name: req.user.name, role: req.user.role }
    });
    res.json({ success: true, message: `${result.name}: ${result.already ? 'already marked' : result.checkOut ? 'checked out' : result.status}`, data: result });
  } catch (err) { next(err); }
};

// Everyone not scanned becomes absent (or on leave), and their parents are told
const finishScan = async (req, res, next) => {
  try {
    const { Attendance, Student } = req.tenantDb;
    const day = await checkDay(req.tenantDb, todayKey());
    const academicYear = req.school.currentAcademicYear;
    const filter = { status: 'active', academicYear, ...(req.body.classId && { class: req.body.classId }) };
    const students = await Student.find(filter).select('class section').lean();
    const leave = new Set((await onLeave(req.tenantDb, 'student', day)).map(String));
    const groups = {};
    students.forEach(s => { (groups[`${s.class}|${s.section || ''}`] ||= []).push(s); });

    const absent = [];
    let onLeaveCount = 0;
    for (const [key, list] of Object.entries(groups)) {
      const [classId, section] = key.split('|');
      const where = { classId, date: day, section: section || { $in: [null, ''] } };
      const reg = await Attendance.findOne(where).lean();
      if (!reg && !req.body.classId) continue; // nobody of this class was scanned: leave it for the teacher
      const seen = new Set((reg?.records || []).map(r => String(r.studentId)));
      const rest = list.filter(s => !seen.has(String(s._id))).map(s => ({ studentId: s._id, status: leave.has(String(s._id)) ? 'leave' : 'absent' }));
      if (!rest.length) continue;
      const by = { markedBy: req.user.profileId || req.user._id, markedByName: req.user.name, markedByRole: req.user.role, markedAt: new Date() };
      if (reg) await Attendance.updateOne({ _id: reg._id }, { $push: { records: { $each: rest } }, $set: by });
      else await Attendance.create({ classId, date: day, academicYear, ...(section && { section }), records: rest, ...by });
      rest.forEach(r => { if (r.status === 'absent') absent.push(r.studentId); else onLeaveCount++; });
    }
    if (absent.length) {
      await notify(req.tenantDb, {
        title: 'Attendance: Absent', message: `Your ward was marked absent on ${fmtDay(day)}.`, type: 'attendance',
        recipientIds: await resolveStudentRecipients(req.tenantDb, absent, { students: false, guardians: true }),
        createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }
    res.json({ success: true, message: `${absent.length} marked absent${onLeaveCount ? `, ${onLeaveCount} on leave` : ''}`, data: { absent: absent.length, onLeave: onLeaveCount } });
  } catch (err) { next(err); }
};

module.exports = {
  scan, finishScan,
  markAttendance, getAttendance, getStudentAttendance, getMonthlyReport, buildMonthly,
  getTodaySummary, markTeacherAttendance, getTeacherAttendance
};
