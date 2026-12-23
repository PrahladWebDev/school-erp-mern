'use strict';

// Attendance by ID card scan (QR), or from a biometric / RFID machine
const AppError = require('../utils/AppError');
const { todayKey, fmtDay } = require('../utils/dates');
const { fullName } = require('../utils/helpers');

// Indian clock time "HH:MM"
const clock = (d = new Date()) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const holidayToday = (tenantDb, day) => tenantDb.CalendarEvent.findOne({ type: 'holiday', startDate: { $lte: day }, endDate: { $gte: day } }).lean();

/**
 * Mark one person present from the code on their card. Students use the
 * admission number, staff the employee ID. A second scan changes nothing for a
 * student, and records the leaving time for staff.
 */
const markByCode = async ({ tenantDb, school, code, by }) => {
  const { Student, Teacher, Attendance, TeacherAttendance } = tenantDb;
  const value = String(code || '').trim();
  if (!value || value.length > 40) throw new AppError('Nothing was scanned', 400);
  const day = todayKey();
  const holiday = await holidayToday(tenantDb, day);
  if (holiday) throw new AppError(`${fmtDay(day)} is a holiday: ${holiday.title}`, 400);
  const time = clock();

  const student = await Student.findOne({ admissionNumber: { $in: [value, value.toUpperCase()] } }).populate('class', 'name').lean();
  if (student) {
    if (student.status !== 'active') throw new AppError(`${fullName(student)} is not an active student`, 400);
    const status = school.lateAfter && time > school.lateAfter ? 'late' : 'present';
    const info = { type: 'student', name: fullName(student), code: student.admissionNumber, className: `${student.class?.name || ''} ${student.section || ''}`.trim(), photo: student.photo?.url, time };
    const key = { classId: student.class._id, date: day, section: student.section || { $in: [null, ''] } };
    const base = { markedBy: by.id, markedByName: by.name, markedByRole: by.role, markedAt: new Date() };

    // Make sure today's register exists; two first scans at once must not clash
    if (!await Attendance.exists(key)) {
      await Attendance.create({ classId: student.class._id, date: day, academicYear: student.academicYear, ...(student.section && { section: student.section }), records: [], ...base })
        .catch(err => { if (err.code !== 11000) throw err; });
    }
    const added = await Attendance.updateOne({ ...key, 'records.studentId': { $ne: student._id } },
      { $push: { records: { studentId: student._id, status, remarks: `Scan ${time}` } }, $set: base });
    if (added.modifiedCount) return { ...info, status };
    // Marked absent earlier (for example, came after the register was closed) → late
    const fixed = await Attendance.updateOne({ ...key, records: { $elemMatch: { studentId: student._id, status: { $in: ['absent', 'leave'] } } } },
      { $set: { 'records.$.status': 'late', 'records.$.remarks': `Scan ${time}`, ...base } });
    if (fixed.modifiedCount) return { ...info, status: 'late' };
    const reg = await Attendance.findOne(key).lean();
    return { ...info, already: true, status: reg.records.find(r => String(r.studentId) === String(student._id)).status };
  }

  const teacher = await Teacher.findOne({ employeeId: { $in: [value, value.toUpperCase()] }, status: { $in: ['active', 'on_leave'] } }).lean();
  if (!teacher) throw new AppError(`No student or staff found for "${value}"`, 404);
  const info = { type: 'staff', name: fullName(teacher), code: teacher.employeeId, photo: teacher.photo?.url, time };
  const status = school.lateAfter && time > school.lateAfter ? 'late' : 'present';
  const row = await TeacherAttendance.findOne({ teacherId: teacher._id, date: day });
  if (!row) {
    await TeacherAttendance.updateOne({ teacherId: teacher._id, date: day }, { $setOnInsert: { status, checkIn: time, markedBy: by.id } }, { upsert: true });
    return { ...info, status };
  }
  if (!row.checkIn || ['absent', 'leave'].includes(row.status)) {
    row.set({ status, checkIn: time });
    await row.save();
    return { ...info, status };
  }
  // Scanning twice by mistake at the gate is not "leaving"
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  if (minutes(time) - minutes(row.checkIn) < 30) return { ...info, status: row.status, already: true };
  row.checkOut = time;
  await row.save();
  return { ...info, status: row.status, checkOut: true };
};

module.exports = { markByCode, holidayToday };
