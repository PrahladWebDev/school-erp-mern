'use strict';
const express = require('express');
const router = express.Router();
const { protect, restrictTo, schoolBoundary } = require('../middleware/authMiddleware');
const pdfService = require('../services/pdfService');
const { buildMonthly } = require('../controllers/attendanceController');

router.use(protect, restrictTo('super_admin', 'school_admin'), schoolBoundary);

router.get('/attendance-sheet', async (req, res, next) => {
  try {
    const { classId, section, month } = req.query;
    const data = await buildMonthly(req.tenantDb, { classId, section, month });
    const cls = await req.tenantDb.Class.findById(classId).lean();
    const pdf = await pdfService.generateAttendanceSheet({ school: req.school, className: cls?.name || '', section, ...data });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="attendance-${month}.pdf"` });
    res.send(pdf);
  } catch (err) { next(err); }
});

// ─── Student ID Cards ──────────────────────────────────────────────────────────
router.get('/id-cards', async (req, res, next) => {
  try {
    const { Student, Class } = req.tenantDb;
    const { classId, section, academicYear, studentIds } = req.query;

    let filter = { status: 'active' };

    if (studentIds) {
      // Bulk selected students
      const ids = studentIds.split(',').map(id => id.trim()).filter(Boolean);
      const mongoose = require('mongoose');
      filter._id = { $in: ids.map(id => { try { return new mongoose.Types.ObjectId(id); } catch { return null; } }).filter(Boolean) };
    } else if (classId) {
      filter.class = classId;
      if (section) filter.section = section.toUpperCase();
      if (academicYear) filter.academicYear = academicYear;
    } else {
      return res.status(400).json({ success: false, message: 'Provide classId or studentIds' });
    }

    const students = await Student.find(filter)
      .populate('class', 'name')
      .lean();

    if (!students.length) {
      return res.status(404).json({ success: false, message: 'No students found' });
    }

    // Enrich students with class name and section
    const enriched = students.map(s => ({
      ...s,
      className: s.class?.name || '',
      section: s.section || '',
      academicYear: s.academicYear || req.school?.currentAcademicYear || '',
    }));

    const pdf = await pdfService.generateStudentIDCards({
      school: req.school,
      students: enriched
    });

    const filename = classId
      ? `id-cards-class-${Date.now()}.pdf`
      : `id-cards-selected-${Date.now()}.pdf`;

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Card-Count': enriched.length
    });
    res.send(pdf);
  } catch (err) { next(err); }
});

module.exports = router;
