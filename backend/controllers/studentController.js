'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const School = require('../models/global/School');
const User = require('../models/global/User');
const pdfService = require('../services/pdfService');
const { SCHEMAS } = require('../middleware/validateMiddleware');
const { createStudentAccount, linkGuardians, setStudentAccess } = require('../services/accountService');
const { searchRegex, pick, paginate, pageInfo, genPassword, fullName } = require('../utils/helpers');
const { assertStudentAccess, isAdmin } = require('../utils/access');
const { nextSeq } = require('../utils/counter');
const { dayKey, todayKey } = require('../utils/dates');
const { logger } = require('../utils/logger');
const { membersOf, asOfYear } = require('../utils/session');

// Update cached counts on the School document
const syncSchoolStats = async (schoolId, tenantDb) => {
  try {
    const { Student, Teacher } = tenantDb;
    const [totalStudents, totalTeachers] = await Promise.all([
      Student.countDocuments({ status: 'active' }),
      Teacher.countDocuments({ status: 'active' })
    ]);
    await School.findByIdAndUpdate(schoolId, {
      'stats.totalStudents': totalStudents,
      'stats.totalTeachers': totalTeachers,
      'stats.lastUpdated': new Date()
    });
  } catch (e) {
    logger.warn('syncSchoolStats failed: ' + e.message);
  }
};

const EDITABLE = [
  'rollNumber', 'firstName', 'lastName', 'gender', 'dateOfBirth', 'bloodGroup', 'aadharNumber',
  'religion', 'caste', 'category', 'nationality', 'motherTongue', 'mobileNumber', 'email',
  'emergencyContact', 'address', 'admissionDate', 'class', 'section', 'academicYear', 'previousSchool'
];

// Teachers don't need the full Aadhaar number
const forViewer = (req, student) => {
  const s = student.toObject ? student.toObject() : student;
  // Library and transport only need to find the student and the parent's phone
  if (['librarian', 'transport_manager'].includes(req.user.role)) {
    return pick(s, ['_id', 'firstName', 'lastName', 'admissionNumber', 'rollNumber', 'class', 'section', 'photo', 'status', 'transport']);
  }
  if (!isAdmin(req.user) && !['student', 'parent'].includes(req.user.role) && s.aadharNumber) s.aadharNumber = `XXXX-XXXX-${s.aadharNumber.slice(-4)}`;
  return s;
};

const checkAadhaar = async (Student, aadharNumber, excludeId) => {
  if (!aadharNumber) return;
  const same = await Student.findOne({ aadharNumber, _id: { $ne: excludeId } }).select('firstName lastName admissionNumber').lean();
  if (same) throw new AppError(`This Aadhaar number already belongs to ${fullName(same)} (${same.admissionNumber})`, 409);
};

const checkSection = (classDoc, section) => {
  if (section && classDoc.sections?.length && !classDoc.sections.includes(section.toUpperCase())) {
    throw new AppError(`${classDoc.name} has no section ${section.toUpperCase()}`, 400);
  }
};

/**
 * Admit one student: checks, record, logins, parent links.
 * Used by the admission form and by the CSV import.
 */
const admitStudent = async (req, body) => {
  const { Student, Class, Enquiry } = req.tenantDb;

  const max = req.school.subscription?.maxStudents;
  if (max && await Student.countDocuments({ status: 'active' }) >= max) {
    throw new AppError(`Your plan allows ${max} active students. Please upgrade to add more.`, 403);
  }

  const classDoc = await Class.findById(body.class).lean();
  if (!classDoc) throw new AppError('Class not found', 404);
  checkSection(classDoc, body.section);
  await checkAadhaar(Student, body.aadharNumber);

  if (body.email && await User.exists({ email: body.email.toLowerCase() })) {
    throw new AppError(`The email ${body.email} is already used by another account`, 409);
  }

  const { enquiryId, ...data } = body;
  if (!data.admissionNumber) delete data.admissionNumber;
  const student = await Student.create({ ...data, createdBy: req.user._id });

  const loginCredentials = [];
  const warnings = [];

  try {
    const { user, credentials } = await createStudentAccount(req.school, student);
    student.userId = user._id;
    loginCredentials.push(credentials);
  } catch (e) {
    logger.warn(`Student account failed: ${e.message}`);
    warnings.push('The student was admitted, but the login could not be created. Use "Reset Login" on the student page.');
  }

  const parents = await linkGuardians(req.school, student);
  loginCredentials.push(...parents.credentials);
  warnings.push(...parents.problems);

  if (classDoc.capacity) {
    const count = await Student.countDocuments({ class: classDoc._id, section: student.section, status: 'active' });
    if (count > classDoc.capacity) {
      warnings.push(`${classDoc.name}${student.section ? ` ${student.section}` : ''} now has ${count} students (capacity ${classDoc.capacity})`);
    }
  }

  if (enquiryId) {
    await Enquiry.updateOne({ _id: enquiryId }, { status: 'admitted', studentId: student._id });
  }

  return { student, loginCredentials, warnings };
};

// ─── @POST /api/students ──────────────────────────────────────────────────────
const createStudent = async (req, res, next) => {
  try {
    const result = await admitStudent(req, req.body);
    await result.student.populate('class', 'name sections');
    syncSchoolStats(req.school._id, req.tenantDb);
    res.status(201).json({ success: true, message: 'Student admitted successfully', data: result });
  } catch (err) { next(err); }
};

// ─── @POST /api/students/import ───────────────────────────────────────────────
// Body: { rows: [...], academicYear }. The page sends small batches, so the
// request never times out while passwords are being hashed.
const importStudents = async (req, res, next) => {
  try {
    const { Class } = req.tenantDb;
    const { rows } = req.body;
    const academicYear = req.body.academicYear || req.school.currentAcademicYear;
    if (!Array.isArray(rows) || !rows.length) return next(new AppError('No rows to import', 400));
    if (rows.length > 25) return next(new AppError('Send at most 25 rows at a time', 400));

    const classes = await Class.find({ academicYear, isActive: true }).lean();
    const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const byName = new Map(classes.map(c => [norm(c.name), c]));
    classes.forEach(c => { if (c.numericName != null) byName.set(String(c.numericName), c); });

    const results = [];
    for (const row of rows) {
      const line = row.line;
      try {
        const cls = byName.get(norm(row.className));
        if (!cls) throw new AppError(`Class "${row.className || ''}" does not exist in ${academicYear}`, 400);

        const guardians = [
          ['father', row.fatherName, row.fatherMobile],
          ['mother', row.motherName, row.motherMobile],
          ['guardian', row.guardianName, row.guardianMobile]
        ].filter(g => g[1]).map(([relation, name, mobile]) => ({ relation, name, mobile: mobile || '' }));

        const { error, value } = SCHEMAS.createStudent.validate({
          ...pick(row, ['firstName', 'lastName', 'rollNumber', 'admissionNumber', 'aadharNumber', 'mobileNumber', 'email', 'religion', 'caste']),
          gender: norm(row.gender),
          dateOfBirth: row.dateOfBirth,
          category: row.category || 'General',
          bloodGroup: row.bloodGroup || 'Unknown',
          section: row.section ? String(row.section).toUpperCase() : '',
          class: String(cls._id),
          academicYear,
          guardians,
          address: { current: pick(row, ['line1', 'village', 'district', 'state', 'pincode']) }
        }, { abortEarly: false, stripUnknown: true });
        if (error) throw new AppError(error.details.map(d => d.message.replace(/"/g, '')).join('; '), 400);

        const { student, loginCredentials } = await admitStudent(req, value);
        results.push({ line, ok: true, admissionNumber: student.admissionNumber, name: fullName(student), loginCredentials });
      } catch (err) {
        results.push({
          line, ok: false, name: `${row.firstName || ''} ${row.lastName || ''}`.trim(),
          error: err.code === 11000 ? 'This admission number already exists' : err.message
        });
      }
    }
    syncSchoolStats(req.school._id, req.tenantDb);
    const imported = results.filter(r => r.ok).length;
    res.json({ success: true, message: `${imported} of ${rows.length} students imported`, data: { imported, results } });
  } catch (err) { next(err); }
};

// ─── @GET /api/students (staff only) ──────────────────────────────────────────
const SORTABLE = ['firstName', 'admissionNumber', 'rollNumber', 'createdAt', 'admissionDate'];
const getAllStudents = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    const { search, classId, section, academicYear, gender, category, bloodGroup, sortBy = 'firstName', sortOrder = 'asc' } = req.query;
    // No status → active. "all" → every status.
    const status = req.query.status === undefined ? 'active' : req.query.status;
    const { page, limit, skip } = paginate(req.query);

    const filter = {};
    const old = req.oldSession;
    if (old) Object.assign(filter, membersOf(old, { classId, section })); // whoever studied that year, wherever they are now
    else {
      if (status && status !== 'all') filter.status = status;
      if (classId) filter.class = classId;
      if (section) filter.section = section.toUpperCase();
      if (academicYear) filter.academicYear = academicYear;
    }
    if (gender) filter.gender = gender;
    if (category) filter.category = category;
    if (bloodGroup) filter.bloodGroup = bloodGroup;

    if (search && search.trim()) {
      // Every word must match something, so "Arjun Deshmukh" works
      filter.$and = search.trim().split(/\s+/).slice(0, 5).map(word => {
        const rx = searchRegex(word);
        const or = [
          { firstName: rx }, { lastName: rx }, { admissionNumber: rx },
          { 'guardians.mobile': rx }, { 'guardians.name': rx }, { mobileNumber: rx }
        ];
        if (isAdmin(req.user)) or.push({ aadharNumber: rx });
        return { $or: or };
      });
    }

    const field = SORTABLE.includes(sortBy) ? sortBy : 'firstName';
    const [students, total] = await Promise.all([
      Student.find(filter)
        .populate('class', 'name numericName')
        .collation({ locale: 'en', numericOrdering: true })
        .sort({ [field]: sortOrder === 'desc' ? -1 : 1, _id: 1 })
        .skip(skip).limit(limit).lean(),
      Student.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: { students: students.map(s => forViewer(req, old ? asOfYear(s, old) : s)), pagination: pageInfo(total, page, limit) }
    });
  } catch (err) { next(err); }
};

// ─── @GET /api/students/:id ───────────────────────────────────────────────────
const getStudentById = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    await assertStudentAccess(req, req.params.id, ['accountant', 'receptionist']);
    const student = await Student.findById(req.params.id)
      .populate('class', 'name sections numericName')
      .populate('transport.routeId', 'name vehicleNumber driverName driverMobile stops');
    if (!student) return next(new AppError('Student not found', 404));
    res.json({ success: true, data: { student: forViewer(req, student) } });
  } catch (err) { next(err); }
};

// ─── @PUT /api/students/:id ───────────────────────────────────────────────────
const updateStudent = async (req, res, next) => {
  try {
    const { Student, Class } = req.tenantDb;
    const student = await Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));

    const updates = pick(req.body, EDITABLE);
    if (updates.class && typeof updates.class === 'object') updates.class = updates.class._id;
    await checkAadhaar(Student, updates.aadharNumber, student._id);

    const classDoc = await Class.findById(updates.class || student.class).lean();
    if (!classDoc) return next(new AppError('Class not found', 404));
    checkSection(classDoc, updates.section ?? student.section);

    // A new class or section needs a new roll number unless one was typed
    const moved = (updates.class && String(updates.class) !== String(student.class)) ||
      (updates.section !== undefined && (updates.section || '').toUpperCase() !== (student.section || ''));
    if (moved && (!updates.rollNumber || updates.rollNumber === student.rollNumber)) updates.rollNumber = '';

    student.set({ ...updates, updatedBy: req.user._id });

    if (Array.isArray(req.body.guardians)) {
      if (!req.body.guardians.some(g => g.name?.trim())) return next(new AppError('At least one parent or guardian is required', 400));
      const old = new Map(student.guardians.map(g => [String(g._id), g.toObject()]));
      student.guardians = req.body.guardians.filter(g => g.name?.trim()).map(g => {
        const before = old.get(String(g._id));
        const clean = pick(g, ['relation', 'name', 'mobile', 'occupation', 'aadhar', 'email']);
        if (!clean.mobile) delete clean.mobile;
        // Same person → keep the parent login; a different mobile/email → link again
        const same = before && (before.mobile || '') === (clean.mobile || '') && (before.email || '') === (clean.email || '');
        return { ...clean, ...(before && { _id: before._id }), ...(same && { userId: before.userId }) };
      });
    }
    await student.save();
    const { credentials, problems } = await linkGuardians(req.school, student);
    if (updates.firstName || updates.lastName !== undefined) {
      await User.updateOne({ _id: student.userId }, { name: fullName(student) });
    }
    await student.populate('class', 'name sections');

    res.json({ success: true, message: 'Student updated', data: { student, loginCredentials: credentials, warnings: problems } });
  } catch (err) { next(err); }
};

// ─── @PATCH /api/students/:id/status ──────────────────────────────────────────
const setStatus = async (req, student, status) => {
  student.status = status;
  student.updatedBy = req.user._id;
  await student.save();
  await setStudentAccess(req.tenantDb, student, status === 'active');
  syncSchoolStats(req.school._id, req.tenantDb);
};

const updateStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['active', 'inactive', 'graduated', 'dropout'].includes(status)) return next(new AppError('Invalid status', 400));
    const student = await req.tenantDb.Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));
    await setStatus(req, student, status);
    res.json({ success: true, message: `Student marked ${status}`, data: { student } });
  } catch (err) { next(err); }
};

// ─── @DELETE /api/students/:id — deactivates, never erases ────────────────────
const deleteStudent = async (req, res, next) => {
  try {
    const student = await req.tenantDb.Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));
    await setStatus(req, student, 'inactive');
    res.json({ success: true, message: 'Student deactivated' });
  } catch (err) { next(err); }
};

// ─── Promotion ────────────────────────────────────────────────────────────────
const promoteMany = async (req, studentIds, { newClassId, newSection, newAcademicYear }) => {
  const { Student, Class } = req.tenantDb;
  if (!Array.isArray(studentIds) || !studentIds.length) throw new AppError('Select at least one student', 400);
  if (!newClassId) throw new AppError('Target class is required', 400);
  if (!/^\d{4}-\d{4}$/.test(newAcademicYear || '')) throw new AppError('Academic year must look like 2026-2027', 400);

  const newClass = await Class.findById(newClassId).lean();
  if (!newClass) throw new AppError('Target class not found', 404);
  if (newClass.academicYear !== newAcademicYear) {
    throw new AppError(`${newClass.name} belongs to ${newClass.academicYear}. Create the ${newAcademicYear} classes first (Classes → Copy to new year).`, 400);
  }
  checkSection(newClass, newSection);

  const students = await Student.find({ _id: { $in: studentIds }, status: 'active' })
    .populate('class', 'name').sort({ firstName: 1, lastName: 1 });
  const nextRoll = {};
  let promoted = 0;

  for (const s of students) {
    if (String(s.class?._id) === String(newClassId) && s.academicYear === newAcademicYear) continue; // already there
    // No section chosen → keep the same one if the new class has it
    const section = (newSection || (newClass.sections?.includes(s.section) ? s.section : newClass.sections?.[0]) || '').toUpperCase();
    if (nextRoll[section] === undefined) nextRoll[section] = await Student.nextRollNumber(newClassId, section, newAcademicYear);

    s.promotionHistory.push({
      fromClass: s.class?._id, fromClassName: s.class?.name, fromSection: s.section, fromRollNumber: s.rollNumber, fromAcademicYear: s.academicYear,
      toClass: newClassId, toClassName: newClass.name, toSection: section, toAcademicYear: newAcademicYear,
      promotedBy: req.user._id
    });
    s.set({ class: newClassId, section, academicYear: newAcademicYear, rollNumber: String(nextRoll[section]++) });
    await s.save();
    promoted++;
  }
  return { promoted, newClass };
};

const promoteStudent = async (req, res, next) => {
  try {
    const { promoted } = await promoteMany(req, [req.params.id], req.body);
    if (!promoted) return next(new AppError('Student not found, not active, or already in that class', 400));
    const student = await req.tenantDb.Student.findById(req.params.id).populate('class', 'name');
    res.json({ success: true, message: 'Student promoted', data: { student } });
  } catch (err) { next(err); }
};

const bulkPromote = async (req, res, next) => {
  try {
    const { promoted, newClass } = await promoteMany(req, req.body.studentIds, req.body);
    res.json({
      success: true,
      message: `${promoted} students promoted to ${newClass.name} for ${req.body.newAcademicYear}`,
      data: { promoted, toClass: newClass.name, newAcademicYear: req.body.newAcademicYear }
    });
  } catch (err) { next(err); }
};

// ─── @POST /api/students/:id/transfer — issue a Transfer Certificate ──────────
const transferStudent = async (req, res, next) => {
  try {
    const { Student, FeePayment, BookIssue } = req.tenantDb;
    const { toSchool, reason, date, conduct, ignoreDues } = req.body;
    if (!reason?.trim()) return next(new AppError('Reason for leaving is required', 400));

    const student = await Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));
    if (student.status === 'transferred') return next(new AppError('A transfer certificate was already issued', 400));

    if (!ignoreDues) {
      const [dues] = await FeePayment.aggregate([
        { $match: { studentId: student._id, dueAmount: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$dueAmount' } } }
      ]);
      const books = await BookIssue.countDocuments({ borrowerId: student._id, status: 'issued' });
      const pending = [];
      if (dues?.total) pending.push(`Rs. ${dues.total.toLocaleString('en-IN')} of fees`);
      if (books) pending.push(`${books} library book(s)`);
      if (pending.length) return next(new AppError(`Dues are pending: ${pending.join(' and ')}`, 409));
    }

    const year = new Date().getFullYear();
    const seq = await nextSeq(Student.db, `tc-${year}`);
    student.transferDetails = {
      date: date ? dayKey(date) : todayKey(), toSchool, reason, conduct: conduct || 'Good',
      tcNumber: `TC/${year}/${String(seq).padStart(4, '0')}`
    };
    await setStatus(req, student, 'transferred');
    res.json({ success: true, message: `Transfer certificate ${student.transferDetails.tcNumber} issued`, data: { student } });
  } catch (err) { next(err); }
};

// ─── @GET /api/students/:id/certificate?type=bonafide|character|tc ────────────
const getCertificate = async (req, res, next) => {
  try {
    const { type = 'bonafide', purpose } = req.query;
    if (!['bonafide', 'character', 'tc'].includes(type)) return next(new AppError('Unknown certificate type', 400));
    const student = await req.tenantDb.Student.findById(req.params.id).populate('class', 'name').lean();
    if (!student) return next(new AppError('Student not found', 404));
    if (type === 'tc' && !student.transferDetails?.tcNumber) return next(new AppError('Issue the transfer certificate first', 400));

    const pdf = await pdfService.generateCertificate({ school: req.school, student, type, purpose });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${type}-${student.admissionNumber}.pdf"` });
    res.send(pdf);
  } catch (err) { next(err); }
};

// ─── Photo & documents ────────────────────────────────────────────────────────
const uploadPhoto = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    if (!req.file) return next(new AppError('No file uploaded', 400));
    const student = await Student.findByIdAndUpdate(
      req.params.id,
      { 'photo.url': req.file.path, 'photo.publicId': req.file.filename },
      { new: true }
    );
    if (!student) return next(new AppError('Student not found', 404));
    if (student.userId) await User.updateOne({ _id: student.userId }, { avatar: { url: req.file.path, publicId: req.file.filename } }); // same face on the login
    res.json({ success: true, message: 'Photo uploaded', data: { photoUrl: req.file.path } });
  } catch (err) { next(err); }
};

const uploadDocument = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    if (!req.file) return next(new AppError('No file uploaded', 400));
    const student = await Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));
    student.documents.push({
      name: req.body.name || req.file.originalname,
      type: req.body.type || req.body.docType || 'other',
      url: req.file.path,
      publicId: req.file.filename
    });
    await student.save();
    res.json({ success: true, message: 'Document uploaded', data: { documents: student.documents } });
  } catch (err) { next(err); }
};

const deleteDocument = async (req, res, next) => {
  try {
    const { deleteFile } = require('../config/cloudinary');
    const student = await req.tenantDb.Student.findById(req.params.id);
    const doc = student?.documents.id(req.params.docId);
    if (!doc) return next(new AppError('Document not found', 404));
    if (doc.publicId) await deleteFile(doc.publicId).catch(() => {});
    doc.deleteOne();
    await student.save();
    res.json({ success: true, message: 'Document removed', data: { documents: student.documents } });
  } catch (err) { next(err); }
};

// ─── @GET /api/students/stats ─────────────────────────────────────────────────
const getStudentStats = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    if (req.oldSession) {
      const list = (await Student.find(membersOf(req.oldSession)).select('gender category class section academicYear promotionHistory').populate('class', 'name numericName').lean()).map(s => asOfYear(s, req.oldSession));
      const group = (of) => Object.entries(list.reduce((g, s) => { const k = of(s); g[k] = (g[k] || 0) + 1; return g; }, {})).map(([_id, count]) => ({ _id, count }));
      return res.json({ success: true, data: {
        total: list.length, active: list.length, inactive: 0, genderDist: group(s => s.gender),
        classDist: group(s => s.class?.name).sort((a, b) => a._id.localeCompare(b._id, 'en', { numeric: true })), categoryDist: group(s => s.category)
      } });
    }
    const filter = req.query.academicYear ? { academicYear: req.query.academicYear } : {};
    const active = { ...filter, status: 'active' };

    const [total, activeCount, genderDist, classDist, categoryDist] = await Promise.all([
      Student.countDocuments(filter),
      Student.countDocuments(active),
      Student.aggregate([{ $match: active }, { $group: { _id: '$gender', count: { $sum: 1 } } }]),
      Student.aggregate([
        { $match: active },
        { $lookup: { from: 'classes', localField: 'class', foreignField: '_id', as: 'classInfo' } },
        { $unwind: '$classInfo' },
        { $group: { _id: '$classInfo.name', order: { $first: '$classInfo.numericName' }, count: { $sum: 1 } } },
        { $sort: { order: 1, _id: 1 } }
      ]),
      Student.aggregate([{ $match: active }, { $group: { _id: '$category', count: { $sum: 1 } } }])
    ]);

    res.json({
      success: true,
      data: { total, active: activeCount, inactive: total - activeCount, genderDist, classDist, categoryDist }
    });
  } catch (err) { next(err); }
};

// ─── @POST /api/students/:id/reset-credentials?for=student|parent ─────────────
const resetStudentCredentials = async (req, res, next) => {
  try {
    const { Student } = req.tenantDb;
    const student = await Student.findById(req.params.id);
    if (!student) return next(new AppError('Student not found', 404));

    let user;
    if (req.query.for === 'parent') {
      const { guardianId } = req.body;
      if (!mongoose.isValidObjectId(guardianId)) return next(new AppError('Select a guardian', 400));
      if (!student.guardians.id(guardianId)) return next(new AppError('Guardian not found', 404));
      if (!student.guardians.id(guardianId).userId) {
        const { credentials, problems } = await linkGuardians(req.school, student);
        if (credentials[0]) return res.json({ success: true, message: 'Login created', data: credentials[0] });
        if (problems[0]) return next(new AppError(problems[0], 400));
      }
      const g = student.guardians.id(guardianId);
      user = g.userId && await User.findById(g.userId);
      if (!user) return next(new AppError('Add a mobile number or email for this guardian first', 400));
    } else {
      user = await User.findOne({ profileId: student._id.toString(), role: 'student' });
      if (!user) {
        const created = await createStudentAccount(req.school, student);
        await Student.updateOne({ _id: student._id }, { userId: created.user._id });
        return res.json({ success: true, message: 'Login created', data: created.credentials });
      }
    }

    const password = genPassword(user.role === 'parent' ? 'Parent' : 'Student');
    user.password = password;
    user.mustChangePassword = true;
    await user.save();
    res.json({
      success: true,
      message: 'Credentials reset successfully',
      data: { role: user.role, name: user.name, email: user.email, password, note: 'They will be asked to set a new password at first login.' }
    });
  } catch (err) { next(err); }
};

module.exports = {
  syncSchoolStats,
  createStudent, importStudents, getAllStudents, getStudentById, updateStudent, updateStatus,
  deleteStudent, promoteStudent, bulkPromote, transferStudent, getCertificate,
  uploadPhoto, uploadDocument, deleteDocument, getStudentStats, resetStudentCredentials
};
