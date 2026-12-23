'use strict';
const express = require('express');
const router = express.Router();
const { homeworkController: ctrl } = require('../controllers/miscControllers');
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { uploadHomework } = require('../config/cloudinary');

const staff = restrictTo('super_admin', 'school_admin', 'teacher');

router.use(protect, schoolBoundary);

router.get('/', ctrl.getAll);
router.post('/', staff, uploadHomework.array('attachments', 5), ctrl.create);
router.get('/:id', ctrl.getById);
router.put('/:id', staff, ctrl.update);
router.delete('/:id', staff, ctrl.delete);

module.exports = router;
