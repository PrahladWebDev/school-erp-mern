'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/studentController');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { uploadStudentPhoto, uploadDocument } = require('../config/cloudinary');
const { validate, SCHEMAS } = require('../middleware/validateMiddleware');
const { ADMIN_ROLES, STAFF_ROLES, OFFICE_ROLES } = require('../utils/access');

const admin = restrictTo(...ADMIN_ROLES);

router.use(protect, schoolBoundary);

router.get('/stats', admin, ctrl.getStudentStats);
router.post('/bulk-promote', admin, ctrl.bulkPromote);
router.post('/import', admin, ctrl.importStudents);
router.get('/', restrictTo(...STAFF_ROLES, ...OFFICE_ROLES), ctrl.getAllStudents);
router.post('/', restrictTo(...ADMIN_ROLES, 'receptionist'), validate(SCHEMAS.createStudent), ctrl.createStudent);
router.get('/:id', ctrl.getStudentById); // students/parents: own record only
router.put('/:id', admin, ctrl.updateStudent);
router.patch('/:id/status', admin, ctrl.updateStatus);
router.delete('/:id', admin, ctrl.deleteStudent);
router.post('/:id/promote', admin, ctrl.promoteStudent);
router.post('/:id/transfer', admin, ctrl.transferStudent);
router.get('/:id/certificate', admin, ctrl.getCertificate);
router.post('/:id/upload-photo', restrictTo(...ADMIN_ROLES, 'receptionist'), uploadStudentPhoto.single('photo'), ctrl.uploadPhoto);
router.post('/:id/documents', admin, uploadDocument.single('document'), ctrl.uploadDocument);
router.delete('/:id/documents/:docId', admin, ctrl.deleteDocument);
router.post('/:id/reset-credentials', admin, ctrl.resetStudentCredentials);

module.exports = router;
