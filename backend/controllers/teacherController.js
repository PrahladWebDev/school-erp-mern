'use strict';

const User = require('../models/global/User');
const AppError = require('../utils/AppError');
const pdfService = require('../services/pdfService');
const { notify } = require('../services/notificationService');
const { syncSchoolStats } = require('./studentController');
const { searchRegex, pick, paginate, pageInfo, round2, genPassword, fullName } = require('../utils/helpers');
const { isAdmin } = require('../utils/access');
const { monthRange, dayKey, todayKey } = require('../utils/dates');

const FIELDS = [
  'firstName', 'lastName', 'gender', 'dateOfBirth', 'bloodGroup', 'aadharNumber', 'religion', 'category',
  'mobile', 'alternateMobile', 'email', 'address', 'qualification', 'department', 'specialization', 'experience',
  'designation', 'joiningDate', 'leavingDate', 'employmentType', 'subjects', 'basicSalary', 'bankDetails', 'status'
];
// Salary, bank and identity details are for the admin and the teacher themself
const PUBLIC_FIELDS = 'firstName lastName employeeId designation department subjects qualification photo status';

const createAccount = async (req, teacher) => {
  const password = genPassword('Teacher');
  const user = await User.create({
    name: fullName(teacher), email: teacher.email, mobile: teacher.mobile, password,
    role: 'teacher', mustChangePassword: true,
    schoolId: req.school._id, schoolCode: req.school.schoolCode,
    profileId: teacher._id.toString(), profileType: 'Teacher'
  });
  return { user, password };
};

const createTeacher = async (req, res, next) => {
  try {
    const { Teacher } = req.tenantDb;
    const max = req.school.subscription?.maxTeachers;
    if (max && await Teacher.countDocuments({ status: 'active' }) >= max) {
      return next(new AppError(`Your plan allows ${max} active staff. Please upgrade to add more.`, 403));
    }
    const wantsAccount = req.body.email && req.body.createAccount !== false;
    // Check first: otherwise the teacher is saved and then the login fails
    if (wantsAccount && await User.exists({ email: req.body.email.toLowerCase().trim() })) {
      return next(new AppError(`The email ${req.body.email} is already used by another account`, 409));
    }

    const data = pick(req.body, FIELDS);
    if (req.body.employeeId?.trim()) data.employeeId = req.body.employeeId.trim();
    const teacher = await Teacher.create({ ...data, createdBy: req.user._id });

    let password = null;
    if (wantsAccount) {
      const account = await createAccount(req, teacher);
      password = account.password;
      teacher.userId = account.user._id;
      await teacher.save();
    }
    syncSchoolStats(req.school._id, req.tenantDb);
    res.status(201).json({ success: true, message: 'Teacher added successfully', data: { teacher, password } });
  } catch (err) { next(err); }
};

const getAllTeachers = async (req, res, next) => {
  try {
    const { Teacher } = req.tenantDb;
    const { status = 'active', search, designation } = req.query;
    const { page, limit, skip } = paginate(req.query);
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (designation) filter.designation = designation;
    if (search?.trim()) {
      const rx = searchRegex(search);
      filter.$or = [{ firstName: rx }, { lastName: rx }, { employeeId: rx }, { mobile: rx }];
    }
    const query = Teacher.find(filter).sort({ firstName: 1, _id: 1 }).skip(skip).limit(limit).lean();
    if (!isAdmin(req.user)) query.select(PUBLIC_FIELDS);
    const [teachers, total] = await Promise.all([query, Teacher.countDocuments(filter)]);
    res.json({ success: true, data: { teachers, pagination: pageInfo(total, page, limit) } });
  } catch (err) { next(err); }
};

const getTeacherById = async (req, res, next) => {
  try {
    const own = isAdmin(req.user) || String(req.user.profileId) === req.params.id;
    const teacher = await req.tenantDb.Teacher.findById(req.params.id).select(own ? '' : PUBLIC_FIELDS);
    if (!teacher) return next(new AppError('Teacher not found', 404));
    res.json({ success: true, data: { teacher } });
  } catch (err) { next(err); }
};

const updateTeacher = async (req, res, next) => {
  try {
    const { Teacher } = req.tenantDb;
    const teacher = await Teacher.findById(req.params.id);
    if (!teacher) return next(new AppError('Teacher not found', 404));
    const data = pick(req.body, FIELDS);

    if (data.email && data.email.toLowerCase().trim() !== teacher.email) {
      const email = data.email.toLowerCase().trim();
      if (await User.exists({ email, _id: { $ne: teacher.userId } })) return next(new AppError(`The email ${email} is already used by another account`, 409));
      if (teacher.userId) await User.updateOne({ _id: teacher.userId }, { email }); // login email changes too
    }
    teacher.set({ ...data, updatedBy: req.user._id });
    if (['resigned', 'terminated'].includes(teacher.status) && !teacher.leavingDate) teacher.leavingDate = todayKey();
    await teacher.save();

    if (teacher.userId) {
      await User.updateOne({ _id: teacher.userId }, {
        name: fullName(teacher), mobile: teacher.mobile, isActive: ['active', 'on_leave'].includes(teacher.status)
      });
    }
    syncSchoolStats(req.school._id, req.tenantDb);
    res.json({ success: true, message: 'Teacher updated', data: { teacher } });
  } catch (err) { next(err); }
};

// ─── PAYROLL ───────────────────────────────────────────────────────────────────
const sumOf = (o) => Object.values(o || {}).reduce((s, v) => s + (Number(v) || 0), 0);
const totals = (basicSalary, allowances, deductions) => {
  const totalSalary = round2(basicSalary + sumOf(allowances));
  return { totalSalary, netSalary: round2(totalSalary - sumOf(deductions)) };
};
const nums = (o, keys) => Object.fromEntries(keys.map(k => [k, Math.max(0, Number(o?.[k]) || 0)]));

// Create this month's salary for every active staff member who has none yet
const runPayroll = async (req, res, next) => {
  try {
    const { Teacher, TeacherAttendance } = req.tenantDb;
    const { month, deductAbsence } = req.body;
    const range = monthRange(month);
    if (!range) return next(new AppError('Select a month', 400));
    if (range.start > todayKey()) return next(new AppError('Payroll cannot be run for a future month', 400));

    const staff = await Teacher.find({ status: { $in: ['active', 'on_leave'] }, joiningDate: { $lt: range.end } });
    const daysInMonth = Math.round((range.end - range.start) / 86400000);
    let created = 0, skipped = 0;
    const noSalary = [];
    for (const t of staff) {
      if (t.salaryRecords.some(r => r.month === month)) { skipped++; continue; }
      if (!(t.basicSalary > 0)) { noSalary.push(fullName(t)); continue; }

      const rows = await TeacherAttendance.find({ teacherId: t._id, date: { $gte: range.start, $lt: range.end } }).select('status').lean();
      const absentDays = rows.reduce((s, r) => s + (r.status === 'absent' ? 1 : r.status === 'half_day' ? 0.5 : 0), 0);
      // Joined during the month → paid only from the joining date
      const joined = dayKey(t.joiningDate);
      const notWorked = joined > range.start ? Math.round((joined - range.start) / 86400000) : 0;
      const basicSalary = round2(t.basicSalary * (daysInMonth - notWorked) / daysInMonth);
      const deductions = { pf: 0, tax: 0, other: deductAbsence ? round2(Math.min(basicSalary, t.basicSalary / daysInMonth * absentDays)) : 0 };
      t.salaryRecords.push({ month, basicSalary, allowances: {}, deductions, absentDays, ...totals(basicSalary, {}, deductions), status: 'pending' });
      await t.save();
      created++;
    }
    res.json({
      success: true,
      message: `Salary created for ${created} staff${skipped ? `, ${skipped} already had it` : ''}`,
      data: { created, skipped, noSalary }
    });
  } catch (err) { next(err); }
};

const findRecord = async (req) => {
  const teacher = await req.tenantDb.Teacher.findById(req.params.id);
  const record = teacher?.salaryRecords.id(req.params.recordId);
  if (!record) throw new AppError('Salary record not found', 404);
  return { teacher, record };
};

const addSalaryRecord = async (req, res, next) => {
  try {
    const teacher = await req.tenantDb.Teacher.findById(req.params.id);
    if (!teacher) return next(new AppError('Teacher not found', 404));
    const { month, remarks } = req.body;
    if (!monthRange(month)) return next(new AppError('Select a month', 400));
    if (teacher.salaryRecords.some(r => r.month === month)) return next(new AppError(`Salary for ${month} already exists`, 409));
    const basicSalary = Number(req.body.basicSalary ?? teacher.basicSalary);
    if (!(basicSalary > 0)) return next(new AppError('Basic salary is required', 400));
    const allowances = nums(req.body.allowances, ['hra', 'da', 'ta', 'other']);
    const deductions = nums(req.body.deductions, ['pf', 'tax', 'other']);
    teacher.salaryRecords.push({ month, basicSalary, allowances, deductions, ...totals(basicSalary, allowances, deductions), remarks, status: 'pending' });
    await teacher.save();
    res.json({ success: true, message: 'Salary record added', data: { salaryRecords: teacher.salaryRecords } });
  } catch (err) { next(err); }
};

const updateSalaryRecord = async (req, res, next) => {
  try {
    const { teacher, record } = await findRecord(req);
    if (record.status === 'paid') return next(new AppError('This salary is already paid', 400));
    const allowances = nums(req.body.allowances, ['hra', 'da', 'ta', 'other']);
    const deductions = nums(req.body.deductions, ['pf', 'tax', 'other']);
    const t = totals(record.basicSalary, allowances, deductions);
    if (t.netSalary < 0) return next(new AppError('Deductions are more than the salary', 400));
    record.set({ allowances, deductions, ...t, remarks: req.body.remarks });
    await teacher.save();
    res.json({ success: true, message: 'Salary updated', data: { record } });
  } catch (err) { next(err); }
};

// Paying also writes the expense, so Accounting always matches payroll
const paySalary = async (req, res, next) => {
  try {
    const { Expense, Teacher } = req.tenantDb;
    const paymentMode = req.body.paymentMode || 'bank_transfer';
    if (!['cash', 'bank_transfer', 'cheque', 'upi'].includes(paymentMode)) return next(new AppError('Invalid payment mode', 400));
    const paidDate = dayKey(req.body.paidDate || todayKey());
    // Claim it first, so a double click cannot pay twice
    const teacher = await Teacher.findOneAndUpdate(
      { _id: req.params.id, salaryRecords: { $elemMatch: { _id: req.params.recordId, status: 'pending' } } },
      { $set: { 'salaryRecords.$.status': 'paid', 'salaryRecords.$.paidDate': paidDate, 'salaryRecords.$.paymentMode': paymentMode } },
      { new: true }
    );
    if (!teacher) return next(new AppError('Salary record not found or already paid', 400));
    const record = teacher.salaryRecords.id(req.params.recordId);
    const expense = await Expense.create({
      title: `Salary ${record.month} - ${fullName(teacher)}`, description: `${teacher.employeeId} salary for ${record.month}`,
      category: 'salary', amount: record.netSalary, date: paidDate, month: paidDate.toISOString().slice(0, 7),
      paymentMode, paidTo: fullName(teacher), academicYear: req.school.currentAcademicYear, createdBy: req.user._id
    });
    record.expenseId = expense._id;
    await teacher.save();
    if (teacher.userId) {
      await notify(req.tenantDb, {
        title: 'Salary Paid', message: `Your salary for ${record.month} (₹${record.netSalary.toLocaleString('en-IN')}) has been paid.`,
        recipientIds: [teacher.userId], createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }
    res.json({ success: true, message: 'Salary marked as paid', data: { record } });
  } catch (err) { next(err); }
};

const deleteSalaryRecord = async (req, res, next) => {
  try {
    const { teacher, record } = await findRecord(req);
    if (record.status === 'paid') return next(new AppError('A paid salary cannot be deleted', 400));
    record.deleteOne();
    await teacher.save();
    res.json({ success: true, message: 'Salary record deleted' });
  } catch (err) { next(err); }
};

const getPayslip = async (req, res, next) => {
  try {
    const pays = isAdmin(req.user) || req.user.role === 'accountant';
    if (!pays && String(req.user.profileId) !== req.params.id) return next(new AppError('You can only view your own payslip.', 403));
    const { teacher, record } = await findRecord(req);
    if (!pays && record.status !== 'paid') return next(new AppError('Payslip is not ready yet', 404));
    const pdf = await pdfService.generatePayslip({ school: req.school, teacher, record });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="payslip-${teacher.employeeId}-${record.month}.pdf"` });
    res.send(pdf);
  } catch (err) { next(err); }
};

const getSalaryRecords = async (req, res, next) => {
  try {
    const { month, status } = req.query;
    // Staff who left stay on the sheet for the months they were paid
    const teachers = await req.tenantDb.Teacher.find(month
      ? { $or: [{ status: { $in: ['active', 'on_leave'] } }, { 'salaryRecords.month': month }] }
      : { status: { $in: ['active', 'on_leave'] } })
      .select('firstName lastName employeeId designation salaryRecords basicSalary').sort({ firstName: 1 }).lean();
    const report = teachers.map(t => ({
      teacherId: t._id, name: fullName(t), employeeId: t.employeeId, designation: t.designation, basicSalary: t.basicSalary,
      records: (t.salaryRecords || []).filter(r => (!month || r.month === month) && (!status || r.status === status))
    }));
    res.json({ success: true, data: { report } });
  } catch (err) { next(err); }
};

const uploadTeacherPhoto = async (req, res, next) => {
  try {
    if (!req.file) return next(new AppError('No file uploaded', 400));
    const teacher = await req.tenantDb.Teacher.findByIdAndUpdate(
      req.params.id, { 'photo.url': req.file.path, 'photo.publicId': req.file.filename }, { new: true }
    );
    if (!teacher) return next(new AppError('Teacher not found', 404));
    if (teacher.userId) await User.updateOne({ _id: teacher.userId }, { avatar: { url: req.file.path, publicId: req.file.filename } });
    res.json({ success: true, message: 'Photo uploaded', data: { photoUrl: req.file.path } });
  } catch (err) { next(err); }
};

const resetTeacherCredentials = async (req, res, next) => {
  try {
    const teacher = await req.tenantDb.Teacher.findById(req.params.id);
    if (!teacher) return next(new AppError('Teacher not found', 404));

    const user = await User.findOne({ profileId: teacher._id.toString(), role: 'teacher' });
    if (!user) {
      if (!teacher.email) return next(new AppError('Teacher has no email address. Update the teacher profile first.', 400));
      const account = await createAccount(req, teacher);
      teacher.userId = account.user._id;
      await teacher.save();
      return res.json({ success: true, message: 'Teacher login created', data: { email: teacher.email, password: account.password } });
    }
    const password = genPassword('Teacher');
    user.password = password;
    user.mustChangePassword = true;
    await user.save();
    res.json({ success: true, message: 'Teacher credentials reset', data: { email: user.email, password } });
  } catch (err) { next(err); }
};

module.exports = {
  createTeacher, getAllTeachers, getTeacherById, updateTeacher,
  runPayroll, addSalaryRecord, updateSalaryRecord, paySalary, deleteSalaryRecord, getPayslip, getSalaryRecords,
  uploadTeacherPhoto, resetTeacherCredentials
};
