'use strict';

// Adds last year's records to the demo schools, so the session switcher has
// something to show. It only adds: nothing of the current session is changed. Each school gets it once.
const mongoose = require('mongoose');
const School = require('../models/global/School');
const User = require('../models/global/User');
const { getTenantConnection } = require('../config/database');
const getTenantModels = require('../models/tenant/index');
const D = require('./demoData');
const { computeResult } = require('./results');
const { buildInstalments, studentFields } = require('../services/feeService');
const { round2, fullName } = require('./helpers');
const { addDays, dayString } = require('./dates');
const { asOfYear, membersOf } = require('./session');

const oid = () => new mongoose.Types.ObjectId();
const pad = (n, w = 2) => String(n).padStart(w, '0');
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const build = async (M, school, index) => {
  const AY = school.currentAcademicYear;
  const Y = Number(AY.slice(0, 4)) - 1;
  const PREV = `${Y}-${Y + 1}`;
  const rnd = random(4321 + index);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const chance = (p) => rnd() < p;
  const at = (month, day) => new Date(Date.UTC(month < 4 ? Y + 1 : Y, month - 1, day));
  const moment = (day, hour, minute = 0) => new Date(new Date(day).getTime() + (hour * 60 + minute - 330) * 60000);
  const stamp = (d) => ({ createdAt: d, updatedAt: d });
  const add = []; // [model name, documents]

  const classes = await M.Class.find({ academicYear: PREV }).sort({ order: 1 }).lean();
  const nowClasses = await M.Class.find({ academicYear: AY }).lean();
  const teachers = await M.Teacher.find().sort({ employeeId: 1 }).lean();
  const admin = await User.findOne({ schoolId: school._id, role: 'school_admin' }).lean();
  const office = await User.findOne({ schoolId: school._id, role: 'accountant' }).lean() || admin;
  if (!classes.length || !teachers.length || !admin) return null;
  const teacherOf = (id) => teachers.find(t => String(t._id) === String(id)) || teachers[0];
  const sameNow = (cls) => nowClasses.find(c => c.name === cls.name);

  // The top class has passed out: a few students of last year who are no longer here
  const top = classes[classes.length - 1];
  const left = Array.from({ length: 6 }, (_, i) => {
    const gender = i % 2 ? 'female' : 'male';
    const lastName = D.LAST[(i * 3 + index + 5) % D.LAST.length];
    return {
      _id: oid(), admissionNumber: `ADM${String(Y).slice(2)}${pad(900 + i, 4)}`, rollNumber: String(i + 1), firstName: (gender === 'male' ? D.BOYS : D.GIRLS)[(i * 5 + index) % 20], lastName, gender,
      class: top._id, section: top.sections[0], academicYear: PREV, status: 'graduated', dateOfBirth: new Date(Date.UTC(Y - 5 - top.numericName, i * 2, 6 + i)), category: 'General', nationality: 'Indian',
      guardians: [{ relation: 'father', name: `${D.FATHERS[(i + index) % D.FATHERS.length]} ${lastName}`, mobile: String(9800000000 + index * 1000 + i) }], admissionDate: new Date(Date.UTC(Y - 2, 3, 5)), ...stamp(new Date(Date.UTC(Y - 2, 3, 5)))
    };
  });
  add.push(['Student', left]);
  const was = (await M.Student.find(membersOf(PREV)).lean()).map(s => asOfYear(s, PREV));
  const groups = classes.flatMap(cls => cls.sections.map(section => ({
    cls, section, now: sameNow(cls),
    students: [...was, ...(cls === top ? left : [])].filter(s => String(s.class?._id || s.class) === String(cls._id) && s.section === section)
      .map((s, i) => ({ ...s, roll: s.rollNumber || String(i + 1), ability: 45 + rnd() * 48, regular: 0.86 + rnd() * 0.13 }))
  }))).filter(g => g.students.length);
  const teacherFor = (g) => teacherOf(g.now?.classTeacher);

  // Calendar and attendance
  const events = [
    ['Summer vacation', 'holiday', at(5, 21), at(6, 30)], ['Independence Day', 'holiday', at(8, 15), at(8, 15)], ['Gandhi Jayanti', 'holiday', at(10, 2), at(10, 2)], ['Autumn break', 'holiday', at(10, 18), at(10, 23)],
    ['Christmas', 'holiday', at(12, 25), at(12, 25)], ['Republic Day', 'holiday', at(1, 26), at(1, 26)], ['Annual function', 'event', at(12, 20), at(12, 20)], ['Annual exams begin', 'exam', at(3, 9), at(3, 14)]
  ];
  add.push(['CalendarEvent', events.map(([title, type, startDate, endDate]) => ({ _id: oid(), title, type, startDate, endDate, createdBy: admin._id }))]);
  const isOpen = (d) => d.getUTCDay() !== 0 && !events.some(h => h[1] === 'holiday' && d >= h[2] && d <= h[3]);
  const days = [];
  for (let d = at(4, 1); d <= at(3, 31); d = addDays(d, 1)) if (isOpen(d)) days.push(d);
  add.push(['Attendance', days.flatMap(d => groups.map(g => {
    const t = teacherFor(g);
    return {
      _id: oid(), classId: g.cls._id, section: g.section, date: d, academicYear: PREV, markedBy: t._id, markedByName: fullName(t), markedByRole: 'teacher', markedAt: moment(d, 9, 5), ...stamp(moment(d, 9, 5)),
      records: g.students.map(s => ({ studentId: s._id, status: chance(s.regular) ? (chance(0.04) ? 'late' : 'present') : chance(0.3) ? 'leave' : 'absent' }))
    };
  }))]);
  add.push(['TeacherAttendance', days.flatMap(d => teachers.map(t => {
    const status = chance(0.95) ? 'present' : chance(0.6) ? 'leave' : 'absent';
    return { _id: oid(), teacherId: t._id, date: d, status, markedBy: admin._id, ...(status === 'present' && { checkIn: '07:45', checkOut: '14:45' }) };
  }))]);

  // Timetable: the same week as this year's class of that name
  const tables = await M.Timetable.find({ academicYear: AY }).lean();
  add.push(['Timetable', groups.flatMap(g => {
    const t = g.now && tables.find(x => String(x.classId) === String(g.now._id) && x.section === g.section);
    return t ? [{ _id: oid(), classId: g.cls._id, section: g.section, academicYear: PREV, isActive: true, createdBy: admin._id, schedule: t.schedule.map(({ _id, ...d }) => ({ ...d, periods: d.periods.map(({ _id: x, ...p }) => p) })) }] : [];
  })]);

  // Exams, marks, report cards
  const PLAN = [['First Unit Test', 'unit_test', at(7, 21), 20, 10], ['Half Yearly Exam', 'half_yearly', at(9, 22), 80, 30], ['Second Unit Test', 'unit_test', at(12, 8), 20, 10], ['Annual Exam', 'annual', at(3, 9), 100, 50]];
  // The same grade scale as this year's exams
  const gradingSystem = ((await M.Exam.findOne({ 'gradingSystem.0': { $exists: true } }).lean())?.gradingSystem || []).map(({ _id, ...g }) => g);
  const exams = [], results = [], finals = [], co = [];
  const areas = ['Work Education', 'Art Education', 'Health & Physical Education', 'Discipline'];
  for (const cls of classes) {
    const mine = groups.filter(g => g.cls === cls);
    const kids = mine.flatMap(g => g.students);
    if (!kids.length) continue;
    const t = teacherFor(mine[0]);
    const components = [];
    for (const [name, examType, start, max, weight] of PLAN) {
      let d = addDays(start, -1);
      const subjects = cls.subjects.map(s => { do { d = addDays(d, 1); } while (!isOpen(d)); return { subjectName: s.name, examDate: d, startTime: '09:00', endTime: max > 50 ? '12:00' : '10:00', maxMarks: max, passMarks: round2(max * 0.35) }; });
      const exam = new M.Exam({ name, examType, academicYear: PREV, classId: cls._id, className: cls.name, startDate: subjects[0].examDate, endDate: d, subjects, gradingSystem, createdBy: admin._id, status: 'completed', isResultPublished: true, publishedAt: moment(addDays(d, 8), 12), admitCardsReleased: true });
      exams.push(exam.toObject());
      components.push({ examId: exam._id, weight });
      const rows = kids.map(s => {
        const marks = subjects.map(sub => {
          const isAbsent = chance(0.01);
          return { subjectName: sub.subjectName, maxMarks: max, passMarks: sub.passMarks, isAbsent, marksObtained: isAbsent ? null : Math.max(0, Math.min(max, Math.round((s.ability + rnd() * 22 - 11) / 100 * max))) };
        });
        marks.forEach(m => { m.grade = computeResult([m], exam.gradingSystem).grade; });
        return { _id: oid(), examId: exam._id, examName: name, examType, studentId: s._id, studentName: fullName(s), admissionNumber: s.admissionNumber, classId: cls._id, className: cls.name, section: s.section, academicYear: PREV, rollNumber: s.roll, marks, ...computeResult(marks, exam.gradingSystem), isPublished: true, enteredBy: t._id, enteredByName: fullName(t), enteredByRole: 'teacher', enteredAt: moment(addDays(d, 4), 15), ...stamp(moment(addDays(d, 4), 15)) };
      });
      let rank = 0;
      rows.filter(r => r.result !== 'absent').sort((a, b) => b.obtainedPercentage - a.obtainedPercentage).forEach((r, i, all) => { if (!i || r.obtainedPercentage !== all[i - 1].obtainedPercentage) rank = i + 1; r.rank = rank; });
      results.push(...rows);
    }
    finals.push({ _id: oid(), classId: cls._id, academicYear: PREV, components, areas, isPublished: true, publishedAt: moment(at(3, 28), 12) });
    kids.forEach(s => co.push({ _id: oid(), studentId: s._id, classId: cls._id, academicYear: PREV, grades: areas.map(area => ({ area, grade: s.ability > 75 ? pick(['A', 'A', 'B']) : pick(['A', 'B', 'B', 'C']) })), remarks: pick(D.REMARKS), enteredByName: fullName(t) }));
  }
  add.push(['Exam', exams], ['Result', results], ['FinalReport', finals], ['CoScholastic', co]);

  // Fees: all paid, except a few families who still owe March
  const structures = [], fees = [], receipts = [];
  const tuition = D.SCHOOLS[index].tuition - 100;
  for (const cls of classes) {
    const structure = new M.FeeStructure({
      name: `${cls.name} Fees`, academicYear: PREV, classId: cls._id, className: cls.name, applicableTo: 'class', isActive: true, createdBy: admin._id, createdByName: admin.name, createdByRole: 'school_admin',
      feeItems: [{ feeType: 'tuition_fee', label: 'Tuition Fee', amount: tuition + cls.numericName * 50, frequency: 'monthly' }, { feeType: 'activity_fee', label: 'Annual Charges', amount: 1400, frequency: 'yearly', dueDate: at(4, 15) }]
    });
    structures.push(structure.toObject());
    for (const s of groups.filter(g => g.cls === cls).flatMap(g => g.students)) {
      const n = fees.length;
      const owes = s.status === 'active' && receipts.length % 97 > 85;
      const base = studentFields({ ...s, class: cls });
      const own = structure.feeItems.flatMap(item => buildInstalments({ item, academicYear: PREV, dueDay: 10 }).map(r => new M.FeePayment({ ...base, academicYear: PREV, feeType: item.feeType, feeLabel: r.label, period: r.period, totalAmount: r.amount, dueDate: r.dueDate, feeStructureId: structure._id, createdBy: admin._id })));
      const byMonth = {};
      own.forEach(f => { (byMonth[dayString(f.dueDate).slice(0, 7)] ||= []).push(f); });
      for (const [m, items] of Object.entries(byMonth).sort()) {
        if (owes && m === `${Y + 1}-03`) continue;
        const when = moment(new Date(`${m}-${pad(2 + n % 8)}T00:00:00Z`), 10, n % 60);
        const paymentMode = pick(['cash', 'upi', 'cash', 'bank_transfer']);
        receipts.push({ when, s, cls, items, paymentMode });
      }
      fees.push(...own);
    }
  }
  receipts.sort((a, b) => a.when - b.when);
  const receiptDocs = receipts.map((r, i) => {
    const receiptNumber = `RCP${String(Y).slice(2)}${pad(i + 1, 6)}`;
    const items = r.items.map(f => {
      f.paymentHistory.push({ amount: f.totalAmount, paymentMode: r.paymentMode, receiptNumber, collectedBy: office._id, paymentDate: r.when });
      return { feePaymentId: f._id, label: f.feeLabel, amount: f.totalAmount, lateFee: 0, balance: 0 };
    });
    return { _id: oid(), receiptNumber, studentId: r.s._id, studentName: fullName(r.s), admissionNumber: r.s.admissionNumber, className: r.cls.name, section: r.s.section, academicYear: PREV, items, totalAmount: round2(items.reduce((t, x) => t + x.amount, 0)), paymentMode: r.paymentMode, paymentDate: r.when, collectedBy: office._id, collectedByName: office.name, status: 'valid', ...stamp(r.when) };
  });
  add.push(['FeeStructure', structures], ['FeePayment', fees], ['Receipt', receiptDocs]);

  // Salaries and expenses, month by month
  const expenses = [];
  const salaries = teachers.map(t => ({ t, records: [] }));
  for (let i = 0; i < 12; i++) {
    const first = new Date(Date.UTC(Y, 3 + i, 1));
    const month = dayString(first).slice(0, 7);
    const payDay = new Date(Date.UTC(Y, 4 + i, 1));
    salaries.forEach(({ t, records }) => {
      const basic = Math.round((t.basicSalary || 10000) * 0.93 / 100) * 100;
      const rec = { _id: oid(), month, basicSalary: basic, allowances: { hra: round2(basic * 0.1), da: 0, ta: 800, other: 0 }, deductions: { pf: round2(basic * 0.05), tax: 0, other: 0 }, absentDays: 0, status: 'paid', paymentMode: 'bank_transfer', paidDate: payDay, expenseId: oid() };
      rec.totalSalary = round2(basic * 1.1 + 800);
      rec.netSalary = round2(rec.totalSalary - rec.deductions.pf);
      records.push(rec);
      expenses.push({ _id: rec.expenseId, title: `Salary ${month} - ${fullName(t)}`, description: `${t.employeeId} salary for ${month}`, category: 'salary', amount: rec.netSalary, date: payDay, month: dayString(payDay).slice(0, 7), paymentMode: 'bank_transfer', paidTo: fullName(t), academicYear: PREV, createdBy: admin._id });
    });
    D.EXPENSES.forEach(([category, title, amount, paidTo], k) => expenses.push({ _id: oid(), title, description: title, category, amount: Math.round(amount * (0.8 + rnd() * 0.25)), date: addDays(first, 4 + k * 4), month, paymentMode: pick(['cash', 'upi', 'bank_transfer']), paidTo, billNumber: `B${month.replace('-', '')}${k + 1}`, academicYear: PREV, createdBy: office._id }));
  }
  add.push(['Expense', expenses]);

  // Homework
  add.push(['Homework', groups.flatMap(g => g.cls.subjects.slice(0, 3).flatMap((s, i) => [at(8, 4 + i), at(2, 3 + i)].map((d, k) => {
    const [title, description] = D.HOMEWORK[(i + k + g.cls.numericName) % D.HOMEWORK.length];
    const t = teacherOf(g.now?.subjects.find(x => x.name === s.name)?.teacherId);
    return { _id: oid(), title, description, classId: g.cls._id, className: g.cls.name, section: g.section, subject: s.name, assignedBy: t._id, teacherName: fullName(t), assignedDate: moment(d, 12), dueDate: addDays(d, 3), academicYear: PREV, status: 'expired', ...stamp(moment(d, 12)) };
  })))]);
  // Small gaps in last year's classes and class history, which older demo data left open
  const teach = classes.map(c => ({ c, t: teacherFor(groups.find(g => g.cls === c) || { now: sameNow(c) }) })).filter(x => !x.c.classTeacher);
  const rolls = groups.flatMap(g => g.students).filter(s => s.status !== 'graduated' && !s.rollNumber);
  const gaps = async () => {
    if (teach.length) await M.Class.bulkWrite(teach.map(({ c, t }) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { classTeacher: t._id } } } })));
    if (rolls.length) await M.Student.bulkWrite(rolls.map(s => ({ updateOne: { filter: { _id: s._id, promotionHistory: { $elemMatch: { fromAcademicYear: PREV, fromRollNumber: null } } }, update: { $set: { 'promotionHistory.$.fromRollNumber': s.roll } } } })));
  };
  return { add, salaries, gaps, year: PREV };
};

// What was added is noted first, so a run that stopped halfway is cleaned up and done again
const fill = async (school, index) => {
  const conn = await getTenantConnection(school._id, school.dbUri);
  const M = getTenantModels(conn);
  const note = conn.collection('lastyearseed');
  const before = await note.findOne({ _id: 'lastyear' });
  if (before?.done) return;
  if (before) {
    for (const [name, ids] of Object.entries(before.ids)) await M[name].deleteMany({ _id: { $in: ids } });
    await M.Teacher.updateMany({}, { $pull: { salaryRecords: { _id: { $in: before.salaryIds } } } });
  } else {
    // Real records of last year are already here: leave the school alone
    const y = Number(school.currentAcademicYear.slice(0, 4)) - 1;
    if (await M.Exam.exists({ academicYear: `${y}-${y + 1}` }) || await M.FeePayment.exists({ academicYear: `${y}-${y + 1}` })) return;
  }
  const out = await build(M, school, index);
  if (!out) return;
  await note.replaceOne({ _id: 'lastyear' }, { done: false, ids: Object.fromEntries(out.add.map(([n, docs]) => [n, docs.map(d => d._id)])), salaryIds: out.salaries.flatMap(s => s.records.map(r => r._id)) }, { upsert: true });
  for (const [name, docs] of out.add) {
    if (name === 'FeePayment') for (let i = 0; i < docs.length; i += 200) await Promise.all(docs.slice(i, i + 200).map(f => f.save())); // the save hook works out paid and due
    else for (let i = 0; i < docs.length; i += 500) await M[name].insertMany(docs.slice(i, i + 500), { timestamps: false });
  }
  for (const { t, records } of out.salaries) await M.Teacher.updateOne({ _id: t._id }, { $push: { salaryRecords: { $each: records, $position: 0 } } });
  await out.gaps();
  await note.updateOne({ _id: 'lastyear' }, { $set: { done: true, at: new Date() } });
  console.log(`✅ ${school.name}: ${out.year} added (${out.add.map(([n, d]) => `${d.length} ${n}`).join(', ')})`);
};

const addLastYear = async () => {
  if (process.env.SEED_DEMO === 'false') return;
  for (const [index, def] of D.SCHOOLS.entries()) {
    const school = await School.findOne({ schoolCode: def.code }).select('+dbUri').lean();
    // Demo schools only: their admin login is marked as demo
    if (school && await User.exists({ schoolId: school._id, role: 'school_admin', isDemo: true })) await fill(school, index);
  }
};

module.exports = { addLastYear };
