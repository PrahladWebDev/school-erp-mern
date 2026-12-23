'use strict';
const express = require('express');
const router = express.Router();
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const AppError = require('../utils/AppError');
const { pick, fullName } = require('../utils/helpers');
const { todayKey } = require('../utils/dates');
const { ownStudentIds, assertStudentAccess } = require('../utils/access');

router.use(protect, schoolBoundary);

router.get('/', async (req, res, next) => {
  try {
    const { Scholarship } = req.tenantDb;
    const { academicYear, isActive } = req.query;
    const filter = {};
    if (academicYear || req.oldSession) filter.academicYear = req.oldSession || academicYear;
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    const scholarships = await Scholarship.find(filter).sort({ createdAt: -1 }).lean();
    // Families see only their own applications
    const ids = await ownStudentIds(req);
    if (ids) scholarships.forEach(s => { s.applications = s.applications.filter(a => ids.includes(String(a.studentId))); });
    res.json({ success: true, data: { scholarships } });
  } catch (err) { next(err); }
});

router.post('/', restrictTo('super_admin', 'school_admin'), async (req, res, next) => {
  try {
    const { Scholarship } = req.tenantDb;
    const body = pick(req.body, ['name', 'description', 'provider', 'providerType', 'type', 'criteria', 'amount', 'eligibility', 'applicationDeadline', 'isActive']);
    if (!body.applicationDeadline) delete body.applicationDeadline;
    const scholarship = await Scholarship.create({
      ...body, academicYear: req.body.academicYear || req.school.currentAcademicYear, createdBy: req.user._id
    });
    res.status(201).json({ success: true, message: 'Scholarship created', data: { scholarship } });
  } catch (err) { next(err); }
});

router.put('/:id', restrictTo('super_admin', 'school_admin'), async (req, res, next) => {
  try {
    const body = pick(req.body, ['name', 'description', 'type', 'criteria', 'amount', 'applicationDeadline', 'isActive']);
    if (body.applicationDeadline === '') body.applicationDeadline = null;
    const scholarship = await req.tenantDb.Scholarship.findByIdAndUpdate(req.params.id, { $set: body }, { new: true, runValidators: true });
    if (!scholarship) return next(new AppError('Scholarship not found', 404));
    res.json({ success: true, message: 'Scholarship updated', data: { scholarship } });
  } catch (err) { next(err); }
});

router.post('/:id/apply', async (req, res, next) => {
  try {
    const { Scholarship, Student } = req.tenantDb;
    const { studentId } = req.body;
    await assertStudentAccess(req, studentId);
    const student = await Student.findById(studentId).lean();
    if (!student) return next(new AppError('Student not found', 404));

    const found = await Scholarship.findById(req.params.id).lean();
    if (!found) return next(new AppError('Scholarship not found', 404));
    if (!found.isActive || (found.applicationDeadline && found.applicationDeadline < todayKey())) return next(new AppError('Applications are closed', 400));

    // The filter stops the same student applying twice
    const scholarship = await Scholarship.findOneAndUpdate({ _id: req.params.id, 'applications.studentId': { $ne: studentId } }, {
      $push: {
        applications: {
          studentId,
          studentName: fullName(student),
          status: 'applied'
        }
      }
    }, { new: true });

    if (!scholarship) return next(new AppError('This student has already applied', 409));
    res.json({ success: true, message: 'Application submitted', data: { scholarship } });
  } catch (err) { next(err); }
});

router.patch('/:id/applications/:applicationId', restrictTo('super_admin', 'school_admin'), async (req, res, next) => {
  try {
    const { Scholarship } = req.tenantDb;
    const { status, amountReceived, remarks } = req.body;
    const scholarship = await Scholarship.findOneAndUpdate(
      { _id: req.params.id, 'applications._id': req.params.applicationId },
      { $set: { 'applications.$.status': status, ...(amountReceived !== undefined && { 'applications.$.amountReceived': amountReceived }), ...(remarks !== undefined && { 'applications.$.remarks': remarks }) } },
      { new: true, runValidators: true }
    );
    if (!scholarship) return next(new AppError('Not found', 404));
    res.json({ success: true, message: 'Application updated', data: { scholarship } });
  } catch (err) { next(err); }
});

module.exports = router;
