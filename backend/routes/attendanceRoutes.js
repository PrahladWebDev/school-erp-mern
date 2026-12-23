'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/attendanceController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { validate, SCHEMAS } = require('../middleware/validateMiddleware');
const { ADMIN_ROLES, STAFF_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
const staff = restrictTo(...STAFF_ROLES);

router.use(protect, schoolBoundary);

router.get('/student/:studentId', ctrl.getStudentAttendance); // students/parents: own only
router.get('/today-summary', staff, ctrl.getTodaySummary);
router.get('/monthly-report', staff, ctrl.getMonthlyReport);
router.post('/scan', restrictTo(...STAFF_ROLES, 'receptionist'), ctrl.scan);
router.post('/scan/finish', restrictTo(...ADMIN_ROLES, 'receptionist'), ctrl.finishScan);
router.get('/teacher', admin, ctrl.getTeacherAttendance);
router.post('/teacher', admin, ctrl.markTeacherAttendance);
router.get('/', staff, ctrl.getAttendance);
router.post('/', staff, validate(SCHEMAS.markAttendance), ctrl.markAttendance);

module.exports = router;
