'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { refreshOverdue } = require('../services/feeService');
const pdfService = require('../services/pdfService');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const { assertStudentAccess, ownStudentIds, isAdmin, isStaff } = require('../utils/access');
const { pick, round2, fullName } = require('../utils/helpers');
const { gradeFor } = require('../utils/results');
const { dayKey, todayKey } = require('../utils/dates');

// Status follows the exam dates
const computeStatus = (exam) => {
  if (exam.status === 'cancelled') return 'cancelled';
  if (exam.isResultPublished) return 'completed';
  if (!exam.startDate) return exam.status;
  const today = todayKey();
  const start = dayKey(exam.startDate);
  const end = exam.endDate ? dayKey(exam.endDate) : start;
  if (today < start) return 'upcoming';
  return today > end ? 'completed' : 'ongoing';
};

const FIELDS = ['name', 'examType', 'academicYear', 'classId', 'startDate', 'endDate', 'subjects', 'gradingSystem', 'status'];

const checkExam = async (req, body) => {
  if (body.subjects) {
    if (!body.subjects.length) throw new AppError('Add at least one subject', 400);
    const names = new Set();
    for (const s of body.subjects) {
      const name = s.subjectName?.trim();
      if (!name) throw new AppError('Every subject needs a name', 400);
      if (names.has(name.toLowerCase())) throw new AppError(`${name} is added twice`, 400);
      names.add(name.toLowerCase());
      s.subjectName = name;
      if (!(Number(s.maxMarks) > 0)) throw new AppError(`Enter maximum marks for ${name}`, 400);
      if (!(Number(s.passMarks) >= 0) || Number(s.passMarks) > Number(s.maxMarks)) throw new AppError(`Pass marks for ${name} must be between 0 and ${s.maxMarks}`, 400);
      if (s.examDate === '') delete s.examDate;
    }
  }
  ['startDate', 'endDate'].forEach(k => { if (body[k] === '') delete body[k]; });
  if (body.startDate && body.endDate && new Date(body.endDate) < new Date(body.startDate)) throw new AppError('End date is before the start date', 400);
  if (body.classId) {
    const cls = await req.tenantDb.Class.findById(body.classId).lean();
    if (!cls) throw new AppError('Class not found', 404);
    body.className = cls.name;
  }
  return body;
};

const createExam = async (req, res, next) => {
  try {
    const { Exam } = req.tenantDb;
    const body = await checkExam(req, pick(req.body, FIELDS));
    if (!body.classId) return next(new AppError('Select a class', 400));
    if (!body.subjects) return next(new AppError('Add at least one subject', 400));
    const exam = await Exam.create({
      ...body, academicYear: body.academicYear || req.school.currentAcademicYear, createdBy: req.user._id
    });
    res.status(201).json({ success: true, message: 'Exam created', data: { exam } });
  } catch (err) { next(err); }
};

const getAllExams = async (req, res, next) => {
  try {
    const { Exam, Student, Result } = req.tenantDb;
    const { academicYear, classId, examType, status } = req.query;
    const filter = {};
    if (academicYear) filter.academicYear = academicYear;
    if (classId) filter.classId = classId;
    if (examType) filter.examType = examType;

    // Students and parents see their own class's exams
    const ids = await ownStudentIds(req);
    if (ids) filter.classId = { $in: await Student.distinct('class', { _id: { $in: ids } }) };

    const rows = await Exam.find(filter).populate('classId', 'name').sort({ startDate: -1, createdAt: -1 }).lean();
    const entered = ids ? [] : await Result.aggregate([
      { $match: { examId: { $in: rows.map(e => e._id) } } }, { $group: { _id: '$examId', n: { $sum: 1 } } }
    ]);
    const n = new Map(entered.map(e => [String(e._id), e.n]));
    let exams = rows.map(e => ({
      ...e, status: computeStatus(e), className: e.classId?.name || e.className, resultsEntered: n.get(String(e._id)) || 0
    }));
    if (status) exams = exams.filter(e => e.status === status);
    res.json({ success: true, data: { exams } });
  } catch (err) { next(err); }
};

const getExamById = async (req, res, next) => {
  try {
    const { Exam, Student } = req.tenantDb;
    const exam = await Exam.findById(req.params.id).populate('classId', 'name sections').lean();
    if (!exam) return next(new AppError('Exam not found', 404));
    const ids = await ownStudentIds(req);
    if (ids && !await Student.exists({ _id: { $in: ids }, class: exam.classId?._id })) return next(new AppError('Exam not found', 404));
    exam.status = computeStatus(exam);
    res.json({ success: true, data: { exam } });
  } catch (err) { next(err); }
};

const updateExam = async (req, res, next) => {
  try {
    const { Exam, Result } = req.tenantDb;
    const exam = await Exam.findById(req.params.id);
    if (!exam) return next(new AppError('Exam not found', 404));
    const body = await checkExam(req, pick(req.body, FIELDS));
    if ((body.classId && String(body.classId) !== String(exam.classId)) || body.subjects) {
      const locked = await Result.exists({ examId: exam._id });
      if (locked) {
        if (body.classId && String(body.classId) !== String(exam.classId)) return next(new AppError('Marks are already entered, so the class cannot change', 400));
        const same = (a, b) => a.length === b.length && a.every((s, i) => s.subjectName === b[i].subjectName && Number(s.maxMarks) === b[i].maxMarks && Number(s.passMarks) === b[i].passMarks);
        if (body.subjects && !same(body.subjects, exam.subjects)) return next(new AppError('Marks are already entered, so only subject dates and times can change', 400));
      }
    }
    exam.set(body);
    await exam.save();
    res.json({ success: true, message: 'Exam updated', data: { exam } });
  } catch (err) { next(err); }
};

const deleteExam = async (req, res, next) => {
  try {
    const { Exam, Result } = req.tenantDb;
    if (await Result.exists({ examId: req.params.id })) return next(new AppError('Marks are already entered. Cancel the exam instead.', 400));
    const exam = await Exam.findByIdAndDelete(req.params.id);
    if (!exam) return next(new AppError('Exam not found', 404));
    res.json({ success: true, message: 'Exam deleted' });
  } catch (err) { next(err); }
};

/**
 * Subjects this user may enter marks for. Admin and class teacher: all.
 * Subject teacher: only the subjects set for them on the Classes page.
 */
const allowedSubjects = async (req, exam) => {
  const all = exam.subjects.map(s => s.subjectName);
  if (isAdmin(req.user)) return all;
  const cls = await req.tenantDb.Class.findById(exam.classId?._id || exam.classId).lean();
  const me = String(req.user.profileId);
  if (!cls) return [];
  if (String(cls.classTeacher) === me) return all;
  const mine = cls.subjects.filter(s => String(s.teacherId) === me).map(s => s.name.toLowerCase());
  return all.filter(s => mine.includes(s.toLowerCase()));
};

// ─── @GET /api/exams/:examId/marks — sheet with students and saved marks ──────
const getMarksSheet = async (req, res, next) => {
  try {
    const { Exam, Student, Result } = req.tenantDb;
    const exam = await Exam.findById(req.params.examId).populate('classId', 'name').lean();
    if (!exam) return next(new AppError('Exam not found', 404));
    const results = await Result.find({ examId: exam._id }).lean();
    // Current students, plus any who already have marks but moved class since
    const students = await Student.find({
      $or: [
        { class: exam.classId?._id, status: 'active', academicYear: exam.academicYear },
        { _id: { $in: results.map(r => r.studentId) } }
      ]
    }).select('firstName lastName admissionNumber rollNumber section').collation({ locale: 'en', numericOrdering: true }).sort({ section: 1, rollNumber: 1 }).lean();
    exam.status = computeStatus(exam);
    res.json({ success: true, data: { exam, students, results, editableSubjects: await allowedSubjects(req, exam) } });
  } catch (err) { next(err); }
};

const updateRanks = async (Result, examId) => {
  const rows = await Result.find({ examId, result: { $in: ['pass', 'fail'] } }).select('obtainedPercentage').sort({ obtainedPercentage: -1 }).lean();
  let rank = 0;
  const ops = rows.map((r, i) => {
    if (i === 0 || r.obtainedPercentage !== rows[i - 1].obtainedPercentage) rank = i + 1; // equal marks share a rank
    return { updateOne: { filter: { _id: r._id }, update: { $set: { rank } } } };
  });
  await Result.updateMany({ examId, result: { $nin: ['pass', 'fail'] } }, { $unset: { rank: 1 } });
  if (ops.length) await Result.bulkWrite(ops);
};

// ─── Enter Marks ───────────────────────────────────────────────────────────────
// { results: [{ studentId, marks: [{ subjectName, marksObtained, isAbsent }] }] }
// Blank marks stay blank (pending). Max/pass marks always come from the exam.
const enterMarks = async (req, res, next) => {
  try {
    const { Result, Exam, Student } = req.tenantDb;
    const rows = req.body.results || (req.body.marks || []).map(m => ({ studentId: m.studentId, marks: m.subjectMarks }));
    if (!Array.isArray(rows) || !rows.length) return next(new AppError('No results data provided', 400));

    const exam = await Exam.findById(req.params.examId).lean();
    if (!exam) return next(new AppError('Exam not found', 404));
    if (computeStatus(exam) === 'cancelled') return next(new AppError('This exam is cancelled', 400));
    const allowed = await allowedSubjects(req, exam);
    if (!allowed.length) return next(new AppError('You are not assigned to this class. Ask the admin to set your subject on the Classes page.', 403));
    if (exam.isResultPublished && !isAdmin(req.user)) return next(new AppError('Results are published. Only the admin can change marks now.', 403));

    const students = new Map((await Student.find({ _id: { $in: rows.map(r => r.studentId) } }).populate('class', 'name').lean()).map(s => [String(s._id), s]));
    const existing = new Map((await Result.find({ examId: exam._id })).map(r => [String(r.studentId), r]));

    // Check every row first, so a typing mistake saves nothing
    const work = [];
    for (const row of rows) {
      const student = students.get(String(row.studentId));
      if (!student) return next(new AppError('Student not found', 404));
      const old = existing.get(String(student._id));
      if (!old && String(student.class?._id) !== String(exam.classId)) return next(new AppError(`${fullName(student)} is not in this exam's class`, 400));
      const sent = new Map((row.marks || []).map(m => [m.subjectName, m]));
      const marks = exam.subjects.map(sub => {
        const prev = old?.marks.find(m => m.subjectName === sub.subjectName);
        const m = allowed.includes(sub.subjectName) ? sent.get(sub.subjectName) : undefined;
        const base = { subjectName: sub.subjectName, subjectCode: sub.subjectCode, maxMarks: sub.maxMarks, passMarks: sub.passMarks };
        if (!m) return { ...base, marksObtained: prev?.marksObtained ?? null, isAbsent: !!prev?.isAbsent, grade: prev?.grade };
        if (m.isAbsent) return { ...base, marksObtained: 0, isAbsent: true, grade: 'AB' };
        if (m.marksObtained === '' || m.marksObtained === null || m.marksObtained === undefined) return { ...base, marksObtained: null, isAbsent: false };
        const value = Number(m.marksObtained);
        if (!(value >= 0) || value > sub.maxMarks) {
          throw new AppError(`${fullName(student)}: ${sub.subjectName} marks must be between 0 and ${sub.maxMarks}`, 400);
        }
        return { ...base, marksObtained: value, isAbsent: false, grade: value < sub.passMarks ? 'F' : gradeFor(exam.gradingSystem, value / sub.maxMarks * 100) };
      });
      if (!old && marks.every(m => m.marksObtained === null && !m.isAbsent)) continue; // nothing typed yet
      work.push({ student, old, marks });
    }

    await Promise.all(work.map(({ student, old, marks }) => {
      const doc = old || new Result({ examId: exam._id, studentId: student._id, classId: exam.classId, className: student.class?.name, section: student.section, rollNumber: student.rollNumber });
      doc.set({
        examName: exam.name, examType: exam.examType, academicYear: exam.academicYear,
        studentName: fullName(student), admissionNumber: student.admissionNumber,
        marks, isPublished: !!exam.isResultPublished,
        enteredBy: req.user._id, enteredByName: req.user.name, enteredByRole: req.user.role, enteredAt: new Date()
      });
      doc.$locals.gradingSystem = exam.gradingSystem;
      return doc.save();
    }));
    await updateRanks(Result, exam._id);

    res.json({ success: true, message: `Marks saved for ${work.length} students`, data: { count: work.length } });
  } catch (err) { next(err); }
};

// ─── Get Results ───────────────────────────────────────────────────────────────
const getResults = async (req, res, next) => {
  try {
    const { Result } = req.tenantDb;
    const { examId, classId, studentId, academicYear } = req.query;
    const filter = {};
    if (examId) filter.examId = examId;
    if (classId) filter.classId = classId;
    if (academicYear) filter.academicYear = academicYear;
    if (studentId) {
      await assertStudentAccess(req, studentId);
      filter.studentId = studentId;
    }
    const ids = await ownStudentIds(req);
    if (ids) {
      if (!studentId) filter.studentId = { $in: ids };
      filter.isPublished = true; // never show unpublished marks outside the staff
    }
    const results = await Result.find(filter)
      .populate('examId', 'name examType gradingSystem startDate')
      .sort(studentId ? { createdAt: -1 } : { rank: 1, studentName: 1 }).limit(2000).lean();
    // Rows without a rank (pending/absent) go last
    if (!studentId) results.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9));
    res.json({ success: true, data: { results, total: results.length } });
  } catch (err) { next(err); }
};

// ─── Publish / unpublish ───────────────────────────────────────────────────────
const publishResults = async (req, res, next) => {
  try {
    const { Result, Exam } = req.tenantDb;
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return next(new AppError('Exam not found', 404));
    const results = await Result.find({ examId: exam._id }).select('studentId result').lean();

    if (req.body.publish === false) {
      await Result.updateMany({ examId: exam._id }, { isPublished: false });
      exam.set({ isResultPublished: false, publishedAt: undefined });
      await exam.save();
      return res.json({ success: true, message: 'Results hidden from students and parents' });
    }

    if (!results.length) return next(new AppError('Enter marks before publishing', 400));
    const pending = results.filter(r => r.result === 'pending').length;
    if (pending) return next(new AppError(`${pending} student(s) still have blank marks. Fill them or mark them absent first.`, 400));

    await Result.updateMany({ examId: exam._id }, { isPublished: true });
    exam.set({ isResultPublished: true, publishedAt: new Date(), status: 'completed' });
    await exam.save();

    const recipientIds = await resolveStudentRecipients(req.tenantDb, results.map(r => r.studentId), { students: true, guardians: true });
    await notify(req.tenantDb, {
      title: 'Exam Results Published', message: `Results for ${exam.name} have been published. Check your report card.`,
      type: 'exam', recipientIds, relatedId: exam._id,
      createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
    });
    res.json({ success: true, message: 'Results published successfully' });
  } catch (err) { next(err); }
};

// ─── Report Card PDF ───────────────────────────────────────────────────────────
const generateReportCard = async (req, res, next) => {
  try {
    const { Result, Exam, Attendance } = req.tenantDb;
    const { examId, studentId } = req.params;
    await assertStudentAccess(req, studentId);
    const [result, exam] = await Promise.all([Result.findOne({ examId, studentId }).lean(), Exam.findById(examId).lean()]);
    if (!result || !exam || (!isStaff(req.user) && !result.isPublished)) return next(new AppError('Result not found for this student', 404));

    const registers = await Attendance.find({ 'records.studentId': studentId, academicYear: exam.academicYear }).select('records').lean();
    const days = registers.map(a => a.records.find(r => String(r.studentId) === studentId).status);
    const attendance = days.length ? { present: days.filter(s => s === 'present' || s === 'late').length, total: days.length } : null;

    const pdf = await pdfService.generateReportCard({ school: req.school, result, exam, gradingSystem: exam.gradingSystem || [], attendance });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="report-card-${result.admissionNumber}.pdf"`,
      'Content-Length': pdf.length
    });
    res.send(pdf);
  } catch (err) { next(err); }
};

// ─── Class Result Analysis ─────────────────────────────────────────────────────
const getClassResultAnalysis = async (req, res, next) => {
  try {
    const { Result } = req.tenantDb;
    const all = await Result.find({ examId: req.params.examId }).lean();
    if (!all.length) return next(new AppError('No results found for this exam', 404));

    const by = (k) => all.filter(r => r.result === k).length;
    const done = all.filter(r => ['pass', 'fail'].includes(r.result));
    const pcts = done.map(r => r.obtainedPercentage || 0);
    const gradeDistribution = done.reduce((acc, r) => { if (r.grade) acc[r.grade] = (acc[r.grade] || 0) + 1; return acc; }, {});

    const subjects = {};
    all.forEach(r => (r.marks || []).forEach(m => {
      if (m.isAbsent || m.marksObtained === null || m.marksObtained === undefined) return;
      const s = (subjects[m.subjectName] ||= { n: 0, sum: 0, pass: 0, max: m.maxMarks, high: 0 });
      s.n++; s.sum += m.marksObtained; s.high = Math.max(s.high, m.marksObtained);
      if (m.marksObtained >= m.passMarks) s.pass++;
    }));

    res.json({
      success: true,
      data: {
        total: all.length, passed: by('pass'), failed: by('fail'), absent: by('absent'), pending: by('pending'),
        passPercentage: done.length ? round2(by('pass') / done.length * 100) : 0,
        avgPercentage: pcts.length ? round2(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0,
        highest: pcts.length ? Math.max(...pcts) : 0, lowest: pcts.length ? Math.min(...pcts) : 0,
        gradeDistribution,
        subjectAnalysis: Object.entries(subjects).map(([subjectName, s]) => ({
          subjectName, avgMarks: round2(s.sum / s.n), maxMarks: s.max, highest: s.high,
          passCount: s.pass, failCount: s.n - s.pass, passPercentage: round2(s.pass / s.n * 100)
        })),
        toppers: done.sort((a, b) => a.rank - b.rank).slice(0, 5).map(r => ({
          studentName: r.studentName, rollNumber: r.rollNumber, percentage: r.obtainedPercentage, rank: r.rank, grade: r.grade
        }))
      }
    });
  } catch (err) { next(err); }
};

// ─── ADMIT CARDS ──────────────────────────────────────────────────────────────
const overdueByStudent = async (req, ids) => {
  const { FeePayment } = req.tenantDb;
  await refreshOverdue(FeePayment);
  const rows = await FeePayment.aggregate([
    { $match: { studentId: { $in: ids }, status: 'overdue' } }, { $group: { _id: '$studentId', due: { $sum: '$dueAmount' } } }
  ]);
  return new Map(rows.map(r => [String(r._id), round2(r.due)]));
};
const examStudents = (req, exam, extra = {}) => req.tenantDb.Student.find({ class: exam.classId, academicYear: exam.academicYear, status: 'active', ...extra })
  .select('firstName lastName admissionNumber rollNumber section guardians photo dateOfBirth')
  .collation({ locale: 'en', numericOrdering: true }).sort({ section: 1, rollNumber: 1 }).lean();

const getAdmitCards = async (req, res, next) => {
  try {
    const exam = await req.tenantDb.Exam.findById(req.params.examId).lean();
    if (!exam) return next(new AppError('Exam not found', 404));
    const students = await examStudents(req, exam);
    const due = await overdueByStudent(req, students.map(s => s._id));
    res.json({
      success: true,
      data: {
        released: !!exam.admitCardsReleased, note: exam.admitCardNote || '', missingDates: exam.subjects.filter(s => !s.examDate).map(s => s.subjectName),
        students: students.map(s => ({ _id: s._id, name: fullName(s), admissionNumber: s.admissionNumber, rollNumber: s.rollNumber, section: s.section, overdue: due.get(String(s._id)) || 0 }))
      }
    });
  } catch (err) { next(err); }
};

const updateAdmitCards = async (req, res, next) => {
  try {
    const exam = await req.tenantDb.Exam.findById(req.params.examId);
    if (!exam) return next(new AppError('Exam not found', 404));
    const { released, note } = req.body;
    if (note !== undefined) exam.admitCardNote = note;
    const first = released && !exam.admitCardsReleased;
    if (released !== undefined) {
      const missing = exam.subjects.filter(s => !s.examDate).map(s => s.subjectName);
      if (released && missing.length) return next(new AppError(`Set the exam date for ${missing.join(', ')} first`, 400));
      exam.admitCardsReleased = !!released;
    }
    await exam.save();
    if (first) {
      const students = await examStudents(req, exam);
      await notify(req.tenantDb, {
        title: 'Admit Card Ready', message: `Download the admit card for ${exam.name}. Overdue fees must be paid first.`, type: 'exam',
        recipientIds: await resolveStudentRecipients(req.tenantDb, students.map(s => s._id), { students: true, guardians: true }), relatedId: exam._id,
        createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }
    res.json({ success: true, message: released === undefined ? 'Saved' : released ? 'Admit cards released to families' : 'Admit cards hidden', data: { exam } });
  } catch (err) { next(err); }
};

// Staff print any student (the admin decides about dues). Families: own child,
// after release, and only when no fee is overdue.
const downloadAdmitCards = async (req, res, next) => {
  try {
    const exam = await req.tenantDb.Exam.findById(req.params.examId).lean();
    if (!exam) return next(new AppError('Exam not found', 404));
    const family = !isStaff(req.user);
    let ids;
    if (family) {
      if (!mongoose.isValidObjectId(req.query.studentIds)) return next(new AppError('Select a student', 400));
      await assertStudentAccess(req, req.query.studentIds);
      if (!exam.admitCardsReleased) return next(new AppError('Admit cards are not released yet', 404));
      ids = [new mongoose.Types.ObjectId(req.query.studentIds)];
      const due = (await overdueByStudent(req, ids)).get(String(ids[0]));
      if (due) return next(new AppError(`₹${due.toLocaleString('en-IN')} of fees is overdue. Pay it to download the admit card.`, 403));
    } else ids = String(req.query.studentIds || '').split(',').filter(id => mongoose.isValidObjectId(id));
    const students = await examStudents(req, exam, { _id: { $in: ids } });
    if (!students.length) return next(new AppError('No students selected', 404));
    const pdf = await pdfService.generateAdmitCards({ school: req.school, exam, students });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="admit-cards.pdf"' });
    res.send(pdf);
  } catch (err) { next(err); }
};

module.exports = {
  getAdmitCards, updateAdmitCards, downloadAdmitCards,
  createExam, getAllExams, getExamById, updateExam, deleteExam, getMarksSheet,
  enterMarks, getResults, publishResults, generateReportCard, getClassResultAnalysis
};
