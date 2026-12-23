'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/examController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { ADMIN_ROLES, STAFF_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);
const staff = restrictTo(...STAFF_ROLES);

router.use(protect, schoolBoundary);

router.get('/', ctrl.getAllExams);
router.post('/', admin, ctrl.createExam);
router.get('/results', ctrl.getResults); // students/parents: own published results only
router.get('/:id', ctrl.getExamById);
router.put('/:id', admin, ctrl.updateExam);
router.delete('/:id', admin, ctrl.deleteExam);
router.get('/:examId/marks', staff, ctrl.getMarksSheet);
router.post('/:examId/marks', staff, ctrl.enterMarks); // teachers: own class/subjects only
router.post('/:examId/publish', admin, ctrl.publishResults);
router.get('/:examId/admit-cards', staff, ctrl.getAdmitCards);
router.put('/:examId/admit-cards', admin, ctrl.updateAdmitCards);
router.get('/:examId/admit-cards/pdf', ctrl.downloadAdmitCards); // families: own child
router.get('/:examId/analysis', staff, ctrl.getClassResultAnalysis);
router.get('/:examId/report-card/:studentId', ctrl.generateReportCard);

module.exports = router;
