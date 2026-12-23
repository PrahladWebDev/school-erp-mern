'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/teacherController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { uploadTeacherPhoto } = require('../config/cloudinary');
const { ADMIN_ROLES, STAFF_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
const payroll = restrictTo(...ADMIN_ROLES, 'accountant');
router.use(protect, schoolBoundary, restrictTo(...STAFF_ROLES, 'accountant', 'librarian'));

router.get('/salary-records', payroll, ctrl.getSalaryRecords);
router.post('/payroll/run', payroll, ctrl.runPayroll);
router.get('/', ctrl.getAllTeachers); // teachers get names and subjects only
router.post('/', admin, ctrl.createTeacher);
router.get('/:id', ctrl.getTeacherById);
router.put('/:id', admin, ctrl.updateTeacher);
router.post('/:id/salary', payroll, ctrl.addSalaryRecord);
router.put('/:id/salary/:recordId', payroll, ctrl.updateSalaryRecord);
router.post('/:id/salary/:recordId/pay', payroll, ctrl.paySalary);
router.delete('/:id/salary/:recordId', payroll, ctrl.deleteSalaryRecord);
router.get('/:id/salary/:recordId/payslip', ctrl.getPayslip); // teachers: own only
router.post('/:id/photo', admin, uploadTeacherPhoto.single('photo'), ctrl.uploadTeacherPhoto);
router.post('/:id/reset-credentials', admin, ctrl.resetTeacherCredentials);

module.exports = router;
