'use strict';
const router = require('express').Router();
const ctrl = require('../controllers/finalReportController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { ADMIN_ROLES, STAFF_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
const staff = restrictTo(...STAFF_ROLES);
router.use(protect, schoolBoundary);
router.get('/', staff, ctrl.getSheet);
router.put('/config', admin, ctrl.saveConfig);
router.put('/co-scholastic', staff, ctrl.saveCoScholastic); // class teacher or admin
router.post('/publish', admin, ctrl.publish);
router.get('/cards', staff, ctrl.classCards);
router.get('/student/:studentId', ctrl.myReports); // families: own, published only
router.get('/student/:studentId/:classId', ctrl.myCard);

module.exports = router;
