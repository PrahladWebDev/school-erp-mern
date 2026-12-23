'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/teacherController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { uploadTeacherPhoto } = require('../config/cloudinary');
const { ADMIN_ROLES, STAFF_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
router.use(protect, schoolBoundary, restrictTo(...STAFF_ROLES));

router.get('/salary-records', admin, ctrl.getSalaryRecords);
router.post('/payroll/run', admin, ctrl.runPayroll);
router.get('/', ctrl.getAllTeachers); // teachers get names and subjects only
router.post('/', admin, ctrl.createTeacher);
router.get('/:id', ctrl.getTeacherById);
router.put('/:id', admin, ctrl.updateTeacher);
router.post('/:id/salary', admin, ctrl.addSalaryRecord);
router.put('/:id/salary/:recordId', admin, ctrl.updateSalaryRecord);
router.post('/:id/salary/:recordId/pay', admin, ctrl.paySalary);
router.delete('/:id/salary/:recordId', admin, ctrl.deleteSalaryRecord);
router.get('/:id/salary/:recordId/payslip', ctrl.getPayslip); // teachers: own only
router.post('/:id/photo', admin, uploadTeacherPhoto.single('photo'), ctrl.uploadTeacherPhoto);
router.post('/:id/reset-credentials', admin, ctrl.resetTeacherCredentials);

module.exports = router;
