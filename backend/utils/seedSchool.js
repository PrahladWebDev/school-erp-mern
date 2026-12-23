'use strict';

// Fills one new, empty school database with a full demo session up to today.
const mongoose = require('mongoose');
const getTenantModels = require('../models/tenant/index');
const D = require('./demoData');
const { computeResult } = require('./results');
const { buildInstalments, spreadDiscount, studentFields } = require('../services/feeService');
const { getCounterModel, yy } = require('./counter');
const { round2, fullName } = require('./helpers');
const { todayKey, addDays, dayString, DAY_MS } = require('./dates');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const oid = () => new mongoose.Types.ObjectId();
const pad = (n, w) => String(n).padStart(w, '0');

// Same numbers on every run, so the demo logins never change
const random = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * @param conn   connection to the school's empty database
 * @param school the School fields (with _id)
 * @param def    its entry in demoData SCHOOLS
 * @param index  0, 1, 2: keeps mobiles and names different between schools
 * @returns the login accounts to create, and the counts
 */
const seedSchool = async ({ conn, school, def, index }) => {
  const M = getTenantModels(conn);
  await Promise.all(Object.values(M).map(m => m.init())); // indexes first
  const rnd = random(1000 + index);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const chance = (p) => rnd() < p;
  const today = todayKey();
  const AY = school.currentAcademicYear;
  const Y = Number(AY.slice(0, 4));
  const PREV = `${Y - 1}-${Y}`;
  const at = (month, day) => new Date(Date.UTC(month < 4 ? Y + 1 : Y, month - 1, day)); // a date inside this session
  const moment = (day, hour, minute = 0) => new Date(Math.min(Date.now() - 60000, new Date(day).getTime() + (hour * 60 + minute - 330) * 60000)); // Indian time, never in the future
  const domain = `${def.code.toLowerCase()}.school`;
  const users = [];
  let phone = 9000000000 + (index + 1) * 100000;
  const mobile = () => String(++phone);
  const login = (role, name, email, extra = {}) => { const u = { _id: oid(), role, name, email: `${email}@${domain}`, ...extra }; users.push(u); return u; };
  const stamp = (d) => ({ createdAt: d, updatedAt: d });
  const insert = async (Model, docs) => { // hooks do not run here, so documents must be complete
    for (let i = 0; i < docs.length; i += 500) await Model.insertMany(docs.slice(i, i + 500), { timestamps: false });
    return docs;
  };
  const setCounter = (key, seq) => getCounterModel(conn).updateOne({ _id: key }, { $set: { seq } }, { upsert: true });

  // ── Logins of the office ────────────────────────────────────────────────────
  const admin = login('school_admin', def.principal, 'admin', { mobile: mobile() });
  const office = {};
  for (const [role, names] of Object.entries(D.OFFICE)) office[role] = login(role, names[index], role === 'transport_manager' ? 'transport' : role, { mobile: mobile() });
  const by = { createdBy: admin._id, createdByName: admin.name };

  // ── Teachers ────────────────────────────────────────────────────────────────
  const teachers = [];
  D.TEACHERS.forEach(([first, last, gender, designation, qualification, salary], i) => {
    const lastName = index ? D.LAST[(i * 3 + index * 5) % D.LAST.length] : last;
    const _id = oid();
    const u = login('teacher', `${first} ${lastName}`, `${first}.${lastName}`.toLowerCase(), { mobile: mobile(), profileId: String(_id), profileType: 'Teacher' });
    teachers.push({
      _id, employeeId: `EMP${yy()}${pad(i + 1, 3)}`, firstName: first, lastName, gender, designation, qualification, email: u.email, mobile: u.mobile, userId: u._id,
      dateOfBirth: new Date(Date.UTC(1975 + (i * 2) % 18, i % 12, 5 + i)), bloodGroup: pick(['A+', 'B+', 'O+', 'AB+']), experience: int(3, 20),
      joiningDate: new Date(Date.UTC(Y - int(2, 9), 5, 15)), employmentType: i % 5 === 4 ? 'contract' : 'permanent', department: i % 2 ? 'Science' : 'Arts',
      basicSalary: Math.round(salary * 0.45 / 100) * 100 + index * 2000, subjects: [], assignedClasses: [], salaryRecords: [], address: { village: def.address.village, district: def.address.district, state: def.address.state }, status: 'active'
    });
  });

  // ── Classes: last session (for history) and this session ────────────────────
  const makeClass = (c, year, active) => ({
    _id: oid(), name: `Class ${c.n}`, numericName: c.n, order: c.n, sections: c.sections, academicYear: year, capacity: 40, isActive: active,
    subjects: c.subjects.map(name => ({ name, maxMarks: 100, passMarks: 35 }))
  });
  const oldClasses = new Map(def.classes.map(c => [c.n, makeClass(c, PREV, true)]));
  const classes = def.classes.map((c, ci) => {
    const cls = makeClass(c, AY, true);
    cls.classTeacher = teachers[ci % teachers.length]._id;
    // One teacher a subject; neighbours get different ones, so the timetable has no clash
    cls.subjects.forEach((s, si) => {
      const t = teachers[(ci + si) % teachers.length];
      s.teacherId = t._id;
      if (!t.subjects.includes(s.name)) t.subjects.push(s.name);
      if (!t.assignedClasses.some(a => a.classId === cls._id)) t.assignedClasses.push({ classId: cls._id, className: cls.name, section: cls.sections[0], isClassTeacher: si === 0 });
    });
    return cls;
  });
  const groups = classes.flatMap(cls => cls.sections.map(section => ({ cls, section, students: [] })));
  const teacherOf = (id) => teachers.find(t => String(t._id) === String(id));

  // ── Transport ───────────────────────────────────────────────────────────────
  const routes = await insert(M.TransportRoute, def.routes.map(([name, stops], i) => ({
    _id: oid(), name, vehicleNumber: `UP00DM${1000 + index * 10 + i}`, driverName: pick(D.FATHERS) + ' Kumar', driverMobile: mobile(), capacity: 40, isActive: true,
    stops: stops.map((s, k) => ({ name: s, pickupTime: `07:${pad(10 + k * 10, 2)}`, dropTime: `14:${pad(40 - k * 10, 2)}`, monthlyFee: 500 + k * 100 }))
  })));

  // ── Students and parents ────────────────────────────────────────────────────
  const students = [];
  const parentPool = []; // some parents have two children
  for (const g of groups) {
    const size = 6 + (g.cls.numericName + g.section.charCodeAt(0)) % 3;
    for (let i = 0; i < size; i++) {
      const n = students.length;
      const gender = i % 2 ? 'female' : 'male';
      const hindi = def.hindiNames && n % 5 === 1;
      const H = D.HINDI;
      const firstName = hindi ? pick(gender === 'male' ? H.boys : H.girls) : (gender === 'male' ? D.BOYS : D.GIRLS)[(n * 7 + index * 3) % 20];
      const sibling = !hindi && n > 12 && n % 9 === 0 ? parentPool[n % parentPool.length] : null;
      const lastName = sibling ? sibling.lastName : hindi ? pick(H.last) : D.LAST[(n * 3 + index) % 20];
      const _id = oid();
      const admissionNumber = `ADM${yy()}${pad(n + 1, 4)}`;
      const family = sibling || (() => {
        const make = (relation, first) => {
          const m = mobile();
          const u = login('parent', `${first} ${lastName}`, `parent.${m}`, { mobile: m, profileId: String(_id), profileType: 'Parent' });
          return { relation, name: u.name, mobile: m, occupation: relation === 'mother' && chance(0.6) ? 'Homemaker' : pick(D.JOBS), userId: u._id };
        };
        const f = { lastName, guardians: [make('father', pick(hindi ? H.fathers : D.FATHERS)), ...(n % 3 === 0 ? [make('mother', pick(hindi ? H.mothers : D.MOTHERS))] : [])] };
        if (!hindi) parentPool.push(f);
        return f;
      })();
      const u = login('student', `${firstName} ${lastName}`, admissionNumber.toLowerCase(), { mobile: family.guardians[0].mobile, profileId: String(_id), profileType: 'Student' });
      const newcomer = n % 8 === 0; // the others came up from the class below
      const from = newcomer ? null : oldClasses.get(g.cls.numericName - 1);
      const route = n % 4 === 2 ? routes[Math.floor(n / 4) % routes.length] : null;
      const s = {
        _id, admissionNumber, rollNumber: String(i + 1), firstName, lastName, gender, class: g.cls._id, section: g.section, academicYear: AY, status: 'active', userId: u._id,
        dateOfBirth: new Date(Date.UTC(Y - 5 - g.cls.numericName, int(0, 11), int(1, 28))), bloodGroup: pick(['A+', 'B+', 'O+', 'AB+', 'O-', 'B-']), category: pick(['General', 'OBC', 'SC', 'General', 'OBC']),
        nationality: 'Indian', motherTongue: 'Hindi', mobileNumber: family.guardians[0].mobile, guardians: family.guardians.map(x => ({ ...x })),
        admissionDate: newcomer ? at(4, int(1, 12)) : new Date(Date.UTC(Y - int(1, 3), 3, int(1, 15))),
        address: { current: { line1: `House ${int(1, 240)}`, village: def.address.village, district: def.address.district, state: def.address.state, pincode: def.address.pincode }, sameAsCurrent: true },
        ...(newcomer && { previousSchool: { name: 'Little Stars Demo School', class: `Class ${Math.max(1, g.cls.numericName - 1)}`, percentage: int(60, 92) } }),
        ...(route && { transport: { routeId: route._id, stopName: pick(route.stops).name } }),
        ...(from && { promotionHistory: [{ fromClass: from._id, fromClassName: from.name, fromSection: from.sections[0], fromAcademicYear: PREV, toClass: g.cls._id, toClassName: g.cls.name, toSection: g.section, toAcademicYear: AY, promotedAt: at(4, 1), promotedBy: admin._id }] })
      };
      s.ability = 45 + rnd() * 48; // steady marks for each child
      s.regular = 0.86 + rnd() * 0.13;
      students.push(s);
      g.students.push(s);
    }
  }
  // Two students who left, for the status filter and certificates
  const left = students.filter((s, i) => i === 20 || i === 41);
  left.forEach((s, i) => {
    s.status = i ? 'inactive' : 'transferred';
    if (!i) s.transferDetails = { date: addDays(today, -40), toSchool: 'Green Valley Demo School', reason: 'Family moved', tcNumber: `TC${today.getUTCFullYear()}0001`, conduct: 'Good' };
    users.find(u => u._id === s.userId).isActive = false;
  });
  await setCounter(`tc-${today.getUTCFullYear()}`, 1);
  const here = students.filter(s => s.status === 'active');
  const parentsOf = (s) => s.guardians.map(g => g.userId);
  groups.forEach(g => { g.students = g.students.filter(s => s.status === 'active'); });

  await insert(M.Class, [...oldClasses.values(), ...classes]);
  await insert(M.Student, students.map(({ ability, regular, ...s }) => ({ ...s, ...stamp(moment(s.admissionDate, 11)) })));

  // ── Calendar ────────────────────────────────────────────────────────────────
  const events = [
    ['Summer vacation', 'holiday', at(5, 21), at(6, 30)], ['Independence Day', 'holiday', at(8, 15), at(8, 15)], ['Gandhi Jayanti', 'holiday', at(10, 2), at(10, 2)],
    ['Autumn break', 'holiday', at(11, 7), at(11, 11)], ['Christmas', 'holiday', at(12, 25), at(12, 25)], ['Republic Day', 'holiday', at(1, 26), at(1, 26)],
    ['Annual function', 'event', at(12, 19), at(12, 19)], ['Annual sports day', 'event', at(1, 16), at(1, 17)], ['Annual exams begin', 'exam', at(3, 8), at(3, 13)],
    ['Parent-teacher meeting', 'meeting', addDays(today, 6), addDays(today, 6)], ['Science exhibition', 'event', addDays(today, 18), addDays(today, 18)]
  ];
  await insert(M.CalendarEvent, events.map(([title, type, startDate, endDate]) => ({ title, type, startDate, endDate, createdBy: admin._id })));
  const holidays = events.filter(e => e[1] === 'holiday');
  const isOpen = (d) => d.getUTCDay() !== 0 && !holidays.some(h => d >= h[2] && d <= h[3]);
  const openDays = [];
  for (let d = at(4, 1); d <= today; d = addDays(d, 1)) if (isOpen(d)) openDays.push(d);

  // ── Attendance ──────────────────────────────────────────────────────────────
  const registers = [];
  for (const d of openDays) {
    groups.forEach((g, gi) => {
      if (d.getTime() === today.getTime() && gi % 5 === 4) return; // a few classes still to mark today
      const t = teacherOf(g.cls.classTeacher);
      registers.push({
        classId: g.cls._id, section: g.section, date: d, academicYear: AY, markedBy: t._id, markedByName: fullName(t), markedByRole: 'teacher', markedAt: moment(d, 9, 5),
        records: g.students.map(s => ({ studentId: s._id, status: chance(s.regular) ? (chance(0.04) ? 'late' : 'present') : chance(0.3) ? 'leave' : 'absent' })), ...stamp(moment(d, 9, 5))
      });
    });
  }
  await insert(M.Attendance, registers);
  const staffDays = [];
  for (const d of openDays) teachers.forEach((t, i) => {
    const status = chance(0.95) ? (chance(0.05) ? 'late' : 'present') : chance(0.5) ? 'leave' : chance(0.5) ? 'absent' : 'half_day';
    const came = ['present', 'late', 'half_day'].includes(status);
    staffDays.push({ teacherId: t._id, date: d, status, markedBy: admin._id, ...(came && { checkIn: `${status === 'late' ? '09' : '07'}:${pad(status === 'late' ? 10 + i : 35 + i, 2)}`, ...(d < today && { checkOut: status === 'half_day' ? '11:30' : '14:45' }) }) });
  });
  await insert(M.TeacherAttendance, staffDays);

  // ── Timetable: no teacher in two rooms at once ──────────────────────────────
  const SLOTS = [['08:00', '08:40'], ['08:40', '09:20'], ['09:20', '10:00'], ['10:00', '10:20'], ['10:20', '11:00'], ['11:00', '11:40'], ['11:40', '12:20']];
  const tables = groups.map(g => ({ classId: g.cls._id, section: g.section, academicYear: AY, isActive: true, createdBy: admin._id, schedule: [], used: {} }));
  for (const day of DAYS.slice(1)) {
    tables.forEach(t => t.schedule.push({ day, periods: [] }));
    SLOTS.forEach(([startTime, endTime], p) => {
      const busy = new Set();
      groups.forEach((g, i) => {
        const periods = tables[i].schedule[tables[i].schedule.length - 1].periods;
        if (p === 3) { periods.push({ periodNumber: 4, startTime, endTime, isBreak: true, breakLabel: 'Lunch Break' }); return; }
        const today_ = new Set(periods.map(x => x.subject));
        const s = [...g.cls.subjects].sort((a, b) => (tables[i].used[a.name] || 0) - (tables[i].used[b.name] || 0)).find(x => !busy.has(String(x.teacherId)) && !today_.has(x.name));
        if (!s) { periods.push({ periodNumber: p + 1, startTime, endTime, subject: today_.has('Games') ? 'Library' : 'Games' }); return; }
        busy.add(String(s.teacherId));
        tables[i].used[s.name] = (tables[i].used[s.name] || 0) + 1;
        periods.push({ periodNumber: p + 1, startTime, endTime, subject: s.name, teacherId: s.teacherId, teacherName: fullName(teacherOf(s.teacherId)) });
      });
    });
  }
  await insert(M.Timetable, tables.map(({ used, ...t }) => t));

  // ── Exams, marks and report cards ───────────────────────────────────────────
  const PLAN = [['First Unit Test', 'unit_test', at(7, 20), 20, 10], ['Half Yearly Exam', 'half_yearly', at(9, 21), 80, 30], ['Second Unit Test', 'unit_test', at(12, 7), 20, 10], ['Annual Exam', 'annual', at(3, 8), 100, 50]];
  const exams = [], results = [], finals = [], co = [];
  let nextReleased = null;
  for (const cls of classes) {
    const kids = groups.filter(g => g.cls === cls).flatMap(g => g.students);
    const mine = [];
    for (const [name, examType, start, max, weight] of PLAN) {
      let d = addDays(start, -1);
      const subjects = cls.subjects.map(s => { do { d = addDays(d, 1); } while (!isOpen(d)); return { subjectName: s.name, examDate: d, startTime: '09:00', endTime: max > 50 ? '12:00' : '10:00', maxMarks: max, passMarks: round2(max * 0.35) }; });
      const end = d;
      const over = end < today;
      const published = over && today - end > 21 * DAY_MS; // a recent exam waits for the admin to publish it
      if (!over && !nextReleased) nextReleased = name;
      const exam = new M.Exam({
        name, examType, academicYear: AY, classId: cls._id, className: cls.name, startDate: subjects[0].examDate, endDate: end, subjects, createdBy: admin._id,
        status: over ? 'completed' : subjects[0].examDate <= today ? 'ongoing' : 'upcoming', isResultPublished: published, ...(published && { publishedAt: moment(addDays(end, 8), 12) }),
        admitCardsReleased: over || name === nextReleased, admitCardNote: 'Bring this card to every exam. Reach 15 minutes early.'
      });
      await exam.save();
      exams.push(exam);
      mine.push({ exam, weight, published });
      if (!over) continue;
      const t = teacherOf(cls.classTeacher);
      const rows = kids.map(s => {
        const marks = subjects.map(sub => {
          const absent = chance(0.012);
          return { subjectName: sub.subjectName, maxMarks: max, passMarks: sub.passMarks, isAbsent: absent, marksObtained: absent ? null : Math.max(0, Math.min(max, Math.round((s.ability + int(-12, 10)) / 100 * max))) };
        });
        marks.forEach(m => { m.grade = computeResult([m], exam.gradingSystem).grade; });
        return { examId: exam._id, examName: name, examType, studentId: s._id, studentName: fullName(s), admissionNumber: s.admissionNumber, classId: cls._id, className: cls.name, section: s.section, academicYear: AY, rollNumber: s.rollNumber, marks, ...computeResult(marks, exam.gradingSystem), isPublished: published, enteredBy: t._id, enteredByName: fullName(t), enteredByRole: 'teacher', enteredAt: moment(addDays(end, 4), 15) };
      });
      let rank = 0;
      [...rows].filter(r => r.result !== 'absent').sort((a, b) => b.obtainedPercentage - a.obtainedPercentage).forEach((r, i, all) => { if (!i || r.obtainedPercentage !== all[i - 1].obtainedPercentage) rank = i + 1; r.rank = rank; });
      results.push(...rows);
    }
    // The first two classes show a finished, published card from the exams held so far
    const done = mine.filter(x => x.published);
    const early = classes.indexOf(cls) < 2 && done.length > 0;
    const use = early ? done : mine;
    const sum = use.reduce((s, x) => s + x.weight, 0);
    const components = use.map(x => ({ examId: x.exam._id, weight: Math.round(x.weight / sum * 100) }));
    components[components.length - 1].weight += 100 - components.reduce((s, c) => s + c.weight, 0);
    const areas = ['Work Education', 'Art Education', 'Health & Physical Education', 'Discipline'];
    finals.push({ classId: cls._id, academicYear: AY, components, areas, isPublished: early, ...(early && { publishedAt: new Date() }) });
    kids.forEach(s => co.push({ studentId: s._id, classId: cls._id, academicYear: AY, grades: areas.map(area => ({ area, grade: s.ability > 75 ? pick(['A', 'A', 'B']) : pick(['A', 'B', 'B', 'C']) })), remarks: pick(D.REMARKS), enteredByName: fullName(teacherOf(cls.classTeacher)) }));
  }
  await insert(M.Result, results);
  await insert(M.FinalReport, finals);
  await insert(M.CoScholastic, co);

  // ── Fees and receipts ───────────────────────────────────────────────────────
  const fees = [], receipts = [];
  const MODES = ['cash', 'upi', 'cash', 'bank_transfer', 'cheque'];
  for (const cls of classes) {
    const structure = new M.FeeStructure({
      name: `${cls.name} Fees`, academicYear: AY, classId: cls._id, className: cls.name, applicableTo: 'class', isActive: true, ...by, createdByRole: 'school_admin',
      feeItems: [
        { feeType: 'tuition_fee', label: 'Tuition Fee', amount: def.tuition + cls.numericName * 50, frequency: 'monthly' },
        { feeType: 'exam_fee', label: 'Exam Fee', amount: 400, frequency: 'yearly', dueDate: at(9, 10) },
        { feeType: 'activity_fee', label: 'Annual Charges', amount: 1500, frequency: 'yearly', dueDate: at(4, 15) }
      ]
    });
    await structure.save();
    for (const s of here.filter(x => x.class === cls._id)) {
      const base = studentFields({ ...s, class: cls });
      const add = (feeType, rows, extra) => rows.forEach(r => fees.push(new M.FeePayment({ ...base, academicYear: AY, feeType, feeLabel: r.label, period: r.period, totalAmount: r.amount, discount: r.discount || 0, dueDate: r.dueDate, createdBy: admin._id, ...extra })));
      const concession = here.indexOf(s) % 11 === 3;
      structure.feeItems.forEach(item => {
        let rows = buildInstalments({ item, academicYear: AY, dueDay: 10 });
        if (concession && item.feeType === 'tuition_fee') rows = spreadDiscount(rows, item.amount * 3);
        add(item.feeType, rows, { feeStructureId: structure._id, ...(concession && item.feeType === 'tuition_fee' && { discountReason: 'Sibling concession' }) });
      });
      if (s.transport) {
        const stop = routes.find(r => r._id === s.transport.routeId).stops.find(x => x.name === s.transport.stopName);
        add('transport_fee', buildInstalments({ item: { label: 'Transport Fee', amount: stop.monthlyFee, frequency: 'monthly' }, academicYear: AY, dueDay: 10 }));
      }
      // Most pay on time; some are one to three months behind; a few pay part
      const n = here.indexOf(s);
      const behind = n % 6 === 4 ? int(1, 3) : 0;
      const cutoff = addDays(today, 8 - behind * 31);
      const due = fees.filter(f => f.studentId === s._id && f.dueDate <= cutoff);
      const byMonth = {};
      due.forEach(f => { (byMonth[dayString(f.dueDate).slice(0, 7)] ||= []).push(f); });
      const months = Object.keys(byMonth).sort();
      months.forEach((m, mi) => {
        const items = byMonth[m];
        const part = n % 13 === 7 && mi === months.length - 1;
        let payDay = new Date(`${m}-${pad(int(2, 10), 2)}T00:00:00Z`);
        if (payDay > today) payDay = addDays(today, -int(0, 3));
        receipts.push({ s, cls, items, part, when: moment(payDay, int(9, 14), int(0, 59)), mode: pick(MODES) });
      });
    }
  }
  // Something was collected today as well
  receipts.sort((a, b) => a.when - b.when).slice(-3).forEach((r, i) => { r.when = moment(today, 9, 20 + i * 7); });
  const receiptDocs = receipts.map((r, i) => {
    const receiptNumber = `RCP${yy()}${pad(i + 1, 6)}`;
    const details = { paymentMode: r.mode, ...(['upi', 'bank_transfer'].includes(r.mode) && { transactionId: `DEMO${index}${pad(i + 1, 8)}` }), ...(r.mode === 'cheque' && { chequeNumber: String(100000 + i), bankName: 'Demo Bank' }) };
    const items = r.items.map(f => {
      const payable = round2(f.totalAmount - f.discount);
      const amount = r.part ? Math.round(payable / 2) : payable;
      f.paymentHistory.push({ amount, ...details, receiptNumber, collectedBy: office.accountant._id, paymentDate: r.when });
      return { feePaymentId: f._id, label: f.feeLabel, amount, lateFee: 0, balance: round2(payable - amount) };
    });
    return { receiptNumber, studentId: r.s._id, studentName: fullName(r.s), admissionNumber: r.s.admissionNumber, className: r.cls.name, section: r.s.section, academicYear: AY, items, totalAmount: round2(items.reduce((t, x) => t + x.amount, 0)), ...details, paymentDate: r.when, collectedBy: office.accountant._id, collectedByName: office.accountant.name, status: 'valid', ...stamp(r.when) };
  });
  // Saved one by one, because the save hook works out paid, due and status
  for (let i = 0; i < fees.length; i += 200) await Promise.all(fees.slice(i, i + 200).map(f => f.save()));
  await insert(M.Receipt, receiptDocs);

  // ── Payroll and expenses ────────────────────────────────────────────────────
  const expenses = [];
  const months = [...new Set(openDays.map(d => dayString(d).slice(0, 7))), dayString(today).slice(0, 7)].filter((m, i, a) => a.indexOf(m) === i);
  const vacation = [`${Y}-05`, `${Y}-06`].filter(m => `${m}-28` <= dayString(today));
  for (const month of [...new Set([...months, ...vacation])].sort()) {
    const last = month === dayString(today).slice(0, 7);
    const payDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)); // the 1st of the next month
    const paid = !last && payDay <= today;
    teachers.forEach(t => {
      const basic = t.basicSalary;
      const rec = { _id: oid(), month, basicSalary: basic, allowances: { hra: round2(basic * 0.1), da: 0, ta: 800, other: 0 }, deductions: { pf: round2(basic * 0.05), tax: 0, other: 0 }, absentDays: 0, status: paid ? 'paid' : 'pending', paymentMode: 'bank_transfer' };
      rec.totalSalary = round2(basic + rec.allowances.hra + rec.allowances.ta);
      rec.netSalary = round2(rec.totalSalary - rec.deductions.pf);
      if (paid) {
        rec.paidDate = payDay;
        rec.expenseId = oid();
        expenses.push({ _id: rec.expenseId, title: `Salary ${month} - ${fullName(t)}`, description: `${t.employeeId} salary for ${month}`, category: 'salary', amount: rec.netSalary, date: payDay, month: dayString(payDay).slice(0, 7), paymentMode: 'bank_transfer', paidTo: fullName(t), academicYear: AY, createdBy: admin._id });
      }
      t.salaryRecords.push(rec);
    });
    D.EXPENSES.forEach(([category, title, amount, paidTo], i) => {
      const date = new Date(`${month}-${pad(5 + i * 4, 2)}T00:00:00Z`);
      if (date <= today) expenses.push({ title, description: title, category, amount: Math.round(amount * (0.85 + rnd() * 0.3)), date, month, paymentMode: pick(['cash', 'upi', 'bank_transfer']), paidTo, billNumber: `B${month.replace('-', '')}${i + 1}`, academicYear: AY, createdBy: office.accountant._id });
    });
  }
  await insert(M.Expense, expenses);
  await insert(M.Teacher, teachers.map(t => ({ ...t, ...stamp(moment(t.joiningDate, 10)) })));

  // ── Homework, notices, leaves ───────────────────────────────────────────────
  const homework = groups.flatMap(g => g.cls.subjects.slice(0, 4).map((s, i) => {
    const [title, description] = D.HOMEWORK[(i + g.cls.numericName) % D.HOMEWORK.length];
    const assignedDate = moment(addDays(today, i === 3 ? -14 : -i), 12);
    return { title, description, classId: g.cls._id, className: g.cls.name, section: g.section, subject: s.name, assignedBy: s.teacherId, teacherName: fullName(teacherOf(s.teacherId)), assignedDate, dueDate: addDays(today, i === 3 ? -10 : i + 2), academicYear: AY, status: i === 3 ? 'expired' : 'active', ...stamp(assignedDate) };
  }));
  await insert(M.Homework, homework);
  const notices = D.NOTICES.map(([title, content, category, targetAudience, isPinned], i) => ({ _id: oid(), title, content, category, targetAudience, isPinned, isAllClasses: true, isActive: true, publishDate: moment(addDays(today, -i * 3), 9), expiryDate: addDays(today, 30 - i), ...by, ...stamp(moment(addDays(today, -i * 3), 9)) }));
  await insert(M.NoticeBoard, notices);
  const leaves = [];
  const leave = (applicantType, p, offset, days, leaveType, reason, status) => {
    const fromDate = addDays(today, offset);
    leaves.push({
      applicantType, applicantId: p._id, applicantName: fullName(p), ...(applicantType === 'student' && { classId: p.class, parentApproval: true }), fromDate, toDate: addDays(fromDate, days - 1), totalDays: days, leaveType, reason, status,
      ...(status !== 'pending' && { approvedBy: admin._id, approvedByName: admin.name, approvedByRole: 'school_admin', approvedAt: moment(addDays(fromDate, -1), 11) }), ...(status === 'rejected' && { rejectionReason: 'Exams are on these days' }), ...stamp(moment(addDays(today, Math.min(offset - 2, -1)), 10))
    });
  };
  [[0, -20, 2, 'sick', 'Fever', 'approved'], [5, 2, 1, 'family', 'Sister\'s wedding', 'pending'], [11, 4, 3, 'medical', 'Eye check-up', 'pending'], [17, -35, 4, 'family', 'Trip to home town', 'rejected'], [23, -8, 1, 'sick', 'Stomach ache', 'approved'], [30, 1, 2, 'casual', 'Family function', 'pending']]
    .forEach(([i, ...x]) => leave('student', here[i], ...x));
  [[1, 5, 1, 'casual', 'Bank work', 'pending'], [3, -12, 2, 'sick', 'Viral fever', 'approved'], [6, 9, 2, 'family', 'Brother\'s wedding', 'pending']].forEach(([i, ...x]) => leave('teacher', teachers[i], ...x));
  await insert(M.Leave, leaves);

  // ── Library ─────────────────────────────────────────────────────────────────
  const books = D.BOOKS.map(([title, author, category, price], i) => ({ _id: oid(), title, author, category, price, publisher: 'Demo Press', shelf: `${'ABCD'[i % 4]}${1 + i % 5}`, accessionNumber: `LIB${pad(i + 1, 5)}`, totalCopies: 3 + i % 4, availableCopies: 3 + i % 4, isActive: true }));
  const issues = [];
  for (let i = 0; i < 30; i++) {
    const book = books[i % books.length];
    const staff = i % 10 === 9;
    const p = staff ? teachers[i % teachers.length] : here[(i * 5) % here.length];
    const back = i % 3 === 0;
    const issueDate = addDays(today, back ? -45 + i : -(i % 24) - 1);
    const dueDate = addDays(issueDate, 14);
    const returnDate = back ? addDays(issueDate, i % 2 ? 18 : 10) : null;
    const fine = returnDate && returnDate > dueDate ? round2((returnDate - dueDate) / DAY_MS * 2) : 0;
    if (!back) book.availableCopies--;
    issues.push({
      bookId: book._id, bookTitle: book.title, accessionNumber: book.accessionNumber, borrowerType: staff ? 'teacher' : 'student', borrowerId: p._id, borrowerName: fullName(p), borrowerCode: staff ? p.employeeId : p.admissionNumber,
      ...(!staff && { className: `${classes.find(c => c._id === p.class).name} ${p.section}` }), issueDate, dueDate, finePerDay: staff ? 0 : 2, fine, finePaid: i % 4 !== 3, status: back ? 'returned' : 'issued', ...(back && { returnDate }), issuedBy: office.librarian._id
    });
  }
  await insert(M.Book, books);
  await insert(M.BookIssue, issues);
  await setCounter('book', books.length);

  // ── Admissions, scholarships ────────────────────────────────────────────────
  const STAGES = ['new', 'contacted', 'visited', 'applied', 'new', 'contacted', 'admitted', 'closed', 'new', 'visited'];
  await insert(M.Enquiry, D.ENQUIRIES.map((studentName, i) => {
    const created = moment(addDays(today, -i * 2 - 1), 11, i * 5);
    return {
      enquiryNumber: `ENQ${yy()}${pad(i + 1, 4)}`, studentName, gender: i % 2 ? 'female' : 'male', classSought: classes[i % classes.length].name, guardianName: `${D.FATHERS[i]} ${studentName.split(' ')[1]}`, relation: 'father', mobile: mobile(), source: ['walk_in', 'phone', 'website', 'referral'][i % 4], status: STAGES[i],
      ...(!['admitted', 'closed'].includes(STAGES[i]) && { followUpDate: addDays(today, i % 4 - 1) }), notes: [{ text: 'Asked about fees and transport.', byName: office.receptionist.name, at: created }], academicYear: AY, createdBy: office.receptionist._id, ...stamp(created),
      ...(STAGES[i] === 'admitted' && { studentId: here[0]._id })
    };
  }));
  await setCounter(`enquiry-${yy()}`, D.ENQUIRIES.length);
  await insert(M.Scholarship, D.SCHOLARSHIPS.map(([name, type, amount, providerType, criteria], i) => ({
    name, type, amount, providerType, provider: providerType === 'trust' ? 'Demo Education Trust' : def.name, criteria, academicYear: AY, applicationDeadline: addDays(today, 20 + i * 10), isActive: true, createdBy: admin._id,
    applications: ['applied', 'under_review', 'approved', 'received'].slice(0, 4 - i).map((status, k) => { const s = here[(i * 9 + k * 4) % here.length]; return { studentId: s._id, studentName: fullName(s), status, appliedDate: addDays(today, -k * 5 - 2), amountReceived: status === 'received' ? amount : 0 }; })
  })));

  // ── Helpdesk, visitors, gate passes ─────────────────────────────────────────
  const classLabel = (s) => `${classes.find(c => c._id === s.class).name} ${s.section}`;
  const tickets = D.TICKETS.map(([category, priority, subject, description, status], i) => {
    const s = here[i * 6];
    const created = moment(addDays(today, -i * 2 - 1), 17, i * 7);
    const reply = (text, internal) => ({ text, internal: !!internal, byId: office.receptionist._id, byName: office.receptionist.name, byRole: 'receptionist', at: new Date(created.getTime() + 3600000 * 15) });
    return {
      _id: oid(), ticketNumber: `HD${yy()}${pad(i + 1, 4)}`, category, priority, subject, description, status, studentId: s._id, studentName: fullName(s), className: classLabel(s), raisedBy: s.guardians[0].userId, raisedByName: s.guardians[0].name, raisedByRole: 'parent',
      messages: status === 'open' ? [] : [reply('Thank you for telling us. We are checking this.'), ...(status === 'in_progress' ? [reply('Asked the accountant for a copy.', true)] : [reply('This is done now. Please reply if anything is left.')])],
      ...(['resolved', 'closed'].includes(status) && { resolvedAt: new Date(created.getTime() + 3600000 * 20) }), ...(status === 'closed' && { closedAt: new Date(created.getTime() + 3600000 * 30) }), ...stamp(created)
    };
  });
  await insert(M.Ticket, tickets);
  await setCounter(`ticket-${yy()}`, tickets.length);
  const visitors = D.VISITORS.map(([name, purpose, toMeet], i) => {
    const checkIn = i < 3 ? new Date(Date.now() - (i + 1) * 25 * 60000) : moment(addDays(today, -i), 10, i * 6);
    return { passNumber: `V${yy()}${pad(D.VISITORS.length - i, 4)}`, name, mobile: mobile(), purpose, toMeet, people: 1 + i % 2, checkIn, ...(i > 1 && { checkOut: new Date(checkIn.getTime() + 20 * 60000) }), createdBy: office.receptionist._id, createdByName: office.receptionist.name, ...stamp(checkIn) };
  });
  await insert(M.Visitor, visitors);
  await setCounter(`visitor-${yy()}`, visitors.length);
  const passes = [['left', 'otp'], ['left', 'admin'], ['cancelled'], ['waiting']].map(([status, verifiedBy], i) => {
    const s = here[3 + i * 7];
    const created = status === 'waiting' ? new Date(Date.now() - 15 * 60000) : moment(addDays(today, i - 6), 11, 10);
    return {
      passNumber: `GP${yy()}${pad(i + 1, 4)}`, studentId: s._id, studentName: fullName(s), admissionNumber: s.admissionNumber, className: classLabel(s), reason: ['Doctor appointment', 'Not feeling well', 'Family function', 'Dentist visit'][i],
      pickupName: s.guardians[0].name, pickupRelation: 'Father', pickupMobile: s.guardians[0].mobile, status, ...(verifiedBy && { verifiedBy, leftAt: new Date(created.getTime() + 8 * 60000) }), ...(verifiedBy === 'admin' && { overrideReason: 'Father confirmed on a phone call' }), createdBy: office.receptionist._id, createdByName: office.receptionist.name, ...stamp(created)
    };
  });
  await insert(M.GatePass, passes);
  await setCounter(`gatepass-${yy()}`, passes.length);

  // ── Notifications ───────────────────────────────────────────────────────────
  const notes = [];
  const say = (title, message, type, to, daysAgo = 0, extra = {}) => { const d = moment(addDays(today, -daysAgo), 10, notes.length % 50); notes.push({ title, message, type, priority: 'normal', recipientRoles: [], recipientIds: [], readBy: [], isActive: true, ...by, ...to, ...extra, ...stamp(d) }); };
  const everyone = ['school_admin', 'teacher', 'parent', 'student', ...Object.keys(D.OFFICE)];
  say(`New Notice: ${notices[0].title}`, notices[0].content.slice(0, 120), 'notice', { recipientRoles: everyone }, 0, { relatedId: notices[0]._id });
  say(`New Notice: ${notices[4].title}`, notices[4].content.slice(0, 120), 'notice', { recipientRoles: ['teacher', ...Object.keys(D.OFFICE)] }, 1);
  leaves.filter(l => l.status === 'pending').forEach(l => say('New Leave Request', `${l.applicantName} applied for ${l.leaveType} leave (${l.totalDays} day${l.totalDays > 1 ? 's' : ''})`, 'leave', { recipientRoles: ['school_admin'] }, 1));
  tickets.filter(t => t.status === 'open').forEach(t => say(`New Request ${t.ticketNumber}`, `${t.raisedByName}: ${t.subject}`, 'helpdesk', { recipientRoles: ['school_admin', 'receptionist'] }, 1, { relatedId: t._id, priority: t.priority === 'urgent' ? 'high' : 'normal' }));
  groups.forEach(g => {
    const hw = homework.find(h => h.classId === g.cls._id && h.section === g.section);
    say(`New Homework: ${hw.subject}`, `${hw.title} — due ${dayString(hw.dueDate)}`, 'homework', { recipientIds: g.students.flatMap(s => [s.userId, ...parentsOf(s)]) });
  });
  here.filter(s => fees.some(f => f.studentId === s._id && f.status === 'overdue')).forEach(s => {
    const due = fees.filter(f => f.studentId === s._id && f.status === 'overdue').reduce((t, f) => t + f.dueAmount, 0);
    say('Fee Reminder', `₹${due.toLocaleString('en-IN')} is overdue for ${fullName(s)}. Please pay at the school office.`, 'fees', { recipientIds: parentsOf(s) }, 2);
  });
  const lastPublished = exams.filter(e => e.isResultPublished).pop();
  if (lastPublished) say('Exam Results Published', `Results for ${lastPublished.name} have been published. Check your report card.`, 'exam', { recipientRoles: ['student', 'parent'] }, 5);
  await insert(M.Notification, notes);

  return { users, stats: { totalStudents: here.length, totalTeachers: teachers.length }, counts: { students: students.length, teachers: teachers.length, classes: classes.length, fees: fees.length, receipts: receiptDocs.length, attendance: registers.length, results: results.length } };
};

module.exports = { seedSchool };
