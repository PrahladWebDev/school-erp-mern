'use strict';

// Final report card: a class's exams combined by weight, plus co-scholastic grades
const AppError = require('../utils/AppError');
const pdfService = require('../services/pdfService');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const { assertStudentAccess, isAdmin, isStaff } = require('../utils/access');
const { gradeFor } = require('../utils/results');
const { round2, fullName } = require('../utils/helpers');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };
const sendPdf = (res, pdf, name) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}.pdf"` });
  res.send(pdf);
};

const getClass = async (req, classId) => {
  const cls = classId && await req.tenantDb.Class.findById(classId).lean();
  if (!cls) throw new AppError('Class not found', 404);
  return cls;
};
const canGrade = (req, cls) => !req.oldSession && (isAdmin(req.user) || (!!cls.classTeacher && String(cls.classTeacher) === String(req.user.profileId)));

/**
 * Every subject: each exam's percentage × its weight, divided by the weights of
 * the exams that have that subject. So a subject missing from a unit test is
 * still scored out of 100.
 */
const combine = (config, exams, results) => {
  const byExam = new Map(results.map(r => [String(r.examId), r]));
  const subjects = new Map();
  let pending = false;
  for (const { examId, weight } of config.components) {
    const exam = exams.get(String(examId));
    if (!exam) continue;
    const result = byExam.get(String(examId));
    for (const sub of exam.subjects) {
      const s = subjects.get(sub.subjectName) || { subjectName: sub.subjectName, scored: 0, pass: 0, weight: 0, parts: {} };
      const m = result?.marks.find(x => x.subjectName === sub.subjectName);
      const blank = !m || (!m.isAbsent && (m.marksObtained === null || m.marksObtained === undefined));
      if (blank) pending = true;
      const got = blank || m.isAbsent ? 0 : m.marksObtained;
      s.scored += got / sub.maxMarks * weight;
      s.pass += sub.passMarks / sub.maxMarks * weight;
      s.weight += weight;
      s.parts[String(examId)] = blank ? null : m.isAbsent ? 'AB' : `${got}/${sub.maxMarks}`;
      subjects.set(sub.subjectName, s);
    }
  }
  const grading = [...exams.values()][0]?.gradingSystem;
  const rows = [...subjects.values()].map(s => {
    const total = round2(s.scored / s.weight * 100);
    const passed = total + 0.001 >= s.pass / s.weight * 100;
    return { subjectName: s.subjectName, parts: s.parts, total, passed, grade: passed ? gradeFor(grading, total) : 'F' };
  });
  const percentage = rows.length ? round2(rows.reduce((t, r) => t + r.total, 0) / rows.length) : 0;
  const result = pending || !rows.length ? 'pending' : rows.every(r => r.passed) ? 'pass' : 'fail';
  return { subjects: rows, percentage, result, grade: result === 'pass' ? gradeFor(grading, percentage) : result === 'fail' ? 'F' : null };
};

const build = async (req, cls) => {
  const { FinalReport, CoScholastic, Exam, Result, Student } = req.tenantDb;
  const academicYear = cls.academicYear;
  const config = await FinalReport.findOne({ classId: cls._id, academicYear }).lean() ||
    { ...new FinalReport({ classId: cls._id, academicYear }).toObject(), components: [], isNew: true };
  const exams = await Exam.find({ classId: cls._id, academicYear, status: { $ne: 'cancelled' } }).sort({ startDate: 1, createdAt: 1 }).lean();
  const examMap = new Map(exams.map(e => [String(e._id), e]));
  config.components = config.components.filter(c => examMap.has(String(c.examId)));

  const results = await Result.find({ examId: { $in: config.components.map(c => c.examId) } }).lean();
  const byStudent = {};
  results.forEach(r => { (byStudent[String(r.studentId)] ||= []).push(r); });
  // Students in the class now, plus those already promoted who sat these exams
  const students = await Student.find({ $or: [{ class: cls._id, status: 'active' }, { _id: { $in: Object.keys(byStudent) } }] })
    .select('firstName lastName admissionNumber rollNumber section dateOfBirth guardians class promotionHistory photo').lean();
  const co = new Map((await CoScholastic.find({ classId: cls._id, academicYear }).lean()).map(c => [String(c.studentId), c]));

  const rows = students.map(s => {
    // After promotion the section shown is the one of that year
    const old = String(s.class) === String(cls._id) ? null : (s.promotionHistory || []).find(p => String(p.fromClass) === String(cls._id));
    const c = co.get(String(s._id));
    return {
      studentId: s._id, name: fullName(s), admissionNumber: s.admissionNumber, section: old ? old.fromSection : s.section,
      rollNumber: byStudent[String(s._id)]?.[0]?.rollNumber || s.rollNumber, dateOfBirth: s.dateOfBirth,
      fatherName: s.guardians?.find(g => g.relation === 'father')?.name, motherName: s.guardians?.find(g => g.relation === 'mother')?.name,
      ...combine(config, examMap, byStudent[String(s._id)] || []),
      coScholastic: c?.grades || [], remarks: c?.remarks || ''
    };
  });
  let rank = 0;
  rows.filter(r => r.result !== 'pending').sort((a, b) => b.percentage - a.percentage)
    .forEach((r, i, all) => { if (!i || r.percentage !== all[i - 1].percentage) rank = i + 1; r.rank = rank; });
  rows.sort((a, b) => (a.section || '').localeCompare(b.section || '') || (parseInt(a.rollNumber, 10) || 9999) - (parseInt(b.rollNumber, 10) || 9999));
  return { config, exams, rows };
};

const getSheet = wrap(async (req, res) => {
  const cls = await getClass(req, req.query.classId);
  const { config, exams, rows } = await build(req, cls);
  res.json({
    success: true,
    data: {
      class: { _id: cls._id, name: cls.name, academicYear: cls.academicYear }, config, rows, canGrade: canGrade(req, cls),
      exams: exams.map(e => ({ _id: e._id, name: e.name, examType: e.examType, subjects: e.subjects.length }))
    }
  });
});

const saveConfig = wrap(async (req, res) => {
  const { FinalReport, Exam } = req.tenantDb;
  const cls = await getClass(req, req.body.classId);
  const components = (req.body.components || []).filter(c => Number(c.weight) > 0).map(c => ({ examId: c.examId, weight: Number(c.weight) }));
  if (!components.length) throw new AppError('Give a weight to at least one exam', 400);
  if (round2(components.reduce((s, c) => s + c.weight, 0)) !== 100) throw new AppError('The weights must add up to 100', 400);
  const ids = [...new Set(components.map(c => String(c.examId)))];
  if (ids.length !== components.length || await Exam.countDocuments({ _id: { $in: ids }, classId: cls._id }) !== ids.length) throw new AppError('Select exams of this class', 400);
  const areas = [...new Set((req.body.areas || []).map(a => String(a).trim().slice(0, 60)).filter(Boolean))].slice(0, 12);
  const config = await FinalReport.findOneAndUpdate({ classId: cls._id, academicYear: cls.academicYear }, { $set: { components, areas } }, { upsert: true, new: true, runValidators: true });
  res.json({ success: true, message: 'Report card setup saved', data: { config } });
});

const saveCoScholastic = wrap(async (req, res) => {
  const { CoScholastic, Student, Result, FinalReport } = req.tenantDb;
  const cls = await getClass(req, req.body.classId);
  if (!canGrade(req, cls)) throw new AppError('Only the class teacher or the admin can enter these grades', 403);
  const config = await FinalReport.findOne({ classId: cls._id, academicYear: cls.academicYear }).lean();
  if (config?.isPublished && !isAdmin(req.user)) throw new AppError('The report card is published. Only the admin can change it now.', 403);
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 500) : [];
  const ids = rows.map(r => r.studentId);
  const known = new Set([
    ...(await Student.distinct('_id', { _id: { $in: ids }, class: cls._id })), ...(await Result.distinct('studentId', { studentId: { $in: ids }, classId: cls._id }))
  ].map(String));
  if (!rows.length || ids.some(id => !known.has(String(id)))) throw new AppError('Some students are not in this class', 400);
  for (const r of rows) {
    await CoScholastic.findOneAndUpdate({ studentId: r.studentId, classId: cls._id, academicYear: cls.academicYear },
      { $set: { grades: (r.grades || []).filter(g => g.grade), remarks: r.remarks, enteredByName: req.user.name } }, { upsert: true, runValidators: true });
  }
  res.json({ success: true, message: `Saved for ${rows.length} students` });
});

const publish = wrap(async (req, res) => {
  const { FinalReport } = req.tenantDb;
  const cls = await getClass(req, req.body.classId);
  const show = req.body.publish !== false;
  const { config, rows } = await build(req, cls);
  if (config.isNew || !config.components.length) throw new AppError('Set the exam weights first', 400);
  const ready = rows.filter(r => r.result !== 'pending');
  if (show && !ready.length) throw new AppError('No student has marks in every exam yet', 400);
  await FinalReport.updateOne({ _id: config._id }, { isPublished: show, publishedAt: show ? new Date() : null });
  if (show) {
    await notify(req.tenantDb, {
      title: 'Final Report Card Published', message: `The ${cls.academicYear} report card for ${cls.name} is ready.`, type: 'exam',
      recipientIds: await resolveStudentRecipients(req.tenantDb, ready.map(r => r.studentId), { students: true, guardians: true }),
      createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
    });
  }
  const left = rows.length - ready.length;
  res.json({ success: true, message: show ? `Published for ${ready.length} students${left ? `. ${left} are still pending` : ''}` : 'Report cards hidden' });
});

const attendanceOf = async (req, studentIds, academicYear) => {
  const rows = await req.tenantDb.Attendance.aggregate([
    { $match: { academicYear } }, { $unwind: '$records' }, { $match: { 'records.studentId': { $in: studentIds } } },
    { $group: { _id: '$records.studentId', total: { $sum: 1 }, present: { $sum: { $cond: [{ $in: ['$records.status', ['present', 'late']] }, 1, 0] } } } }
  ]);
  return new Map(rows.map(r => [String(r._id), r]));
};
const cardsPdf = async (req, cls, sheet, rows) => pdfService.generateFinalReportCards({
  school: req.school, className: cls.name, academicYear: cls.academicYear, config: sheet.config, rows,
  exams: sheet.config.components.map(c => ({ ...c, name: sheet.exams.find(e => String(e._id) === String(c.examId)).name })),
  attendance: await attendanceOf(req, rows.map(r => r.studentId), cls.academicYear)
});

// Staff: the whole class (or chosen students) in one PDF
const classCards = wrap(async (req, res) => {
  const cls = await getClass(req, req.query.classId);
  const sheet = await build(req, cls);
  const ids = req.query.studentIds ? new Set(req.query.studentIds.split(',')) : null;
  const rows = sheet.rows.filter(r => r.result !== 'pending' && (!ids || ids.has(String(r.studentId))));
  if (!rows.length) throw new AppError('No finished report cards to print', 404);
  sendPdf(res, await cardsPdf(req, cls, sheet, rows), `report-cards-${cls.name}`);
});

// Family: every published report card of one child
const myReports = wrap(async (req, res) => {
  const { FinalReport, CoScholastic, Result, Class } = req.tenantDb;
  await assertStudentAccess(req, req.params.studentId);
  const classIds = [...await Result.distinct('classId', { studentId: req.params.studentId }), ...await CoScholastic.distinct('classId', { studentId: req.params.studentId })];
  const published = await FinalReport.find({ classId: { $in: classIds }, isPublished: true }).lean();
  const reports = [];
  for (const f of published) {
    const cls = await Class.findById(f.classId).lean();
    const row = cls && (await build(req, cls)).rows.find(r => String(r.studentId) === req.params.studentId);
    if (row && row.result !== 'pending') reports.push({ classId: cls._id, className: cls.name, academicYear: cls.academicYear, percentage: row.percentage, grade: row.grade, result: row.result, rank: row.rank });
  }
  res.json({ success: true, data: { reports } });
});
const myCard = wrap(async (req, res) => {
  await assertStudentAccess(req, req.params.studentId);
  const cls = await getClass(req, req.params.classId);
  const sheet = await build(req, cls);
  const row = sheet.rows.find(r => String(r.studentId) === req.params.studentId);
  if (!row || row.result === 'pending' || (!sheet.config.isPublished && !isStaff(req.user))) throw new AppError('Report card not found', 404);
  sendPdf(res, await cardsPdf(req, cls, sheet, [row]), `final-report-${row.admissionNumber}`);
});

module.exports = { getSheet, saveConfig, saveCoScholastic, publish, classCards, myReports, myCard };
