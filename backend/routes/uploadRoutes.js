'use strict';
const express = require('express');
const router = express.Router();
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const { uploadDocument, deleteFile } = require('../config/cloudinary');

router.use(protect, schoolBoundary, restrictTo('super_admin', 'school_admin', 'teacher'));

router.post('/document', uploadDocument.single('file'), (req, res, next) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });
  res.json({ success: true, data: { url: req.file.path, publicId: req.file.filename, originalName: req.file.originalname } });
});

router.delete('/document/:publicId(*)', restrictTo('super_admin', 'school_admin'), async (req, res, next) => {
  try {
    // A school may delete only its own files
    if (!req.params.publicId.startsWith(`school_erp/${req.schoolId}/`)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
    await deleteFile(req.params.publicId);
    res.json({ success: true, message: 'File deleted' });
  } catch (err) { next(err); }
});

module.exports = router;
