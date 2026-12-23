'use strict';

const AppError = require('../utils/AppError');
const { notify, resolveClassRecipients } = require('../services/notificationService');
const { refreshOverdue } = require('../services/feeService');
const { ownStudentIds, assertStudentAccess, isAdmin, isStaff, OFFICE_ROLES } = require('../utils/access');
const { searchRegex, pick, paginate, pageInfo, round2, fullName } = require('../utils/helpers');
const { dayKey, todayKey, addDays, fmtDay, monthRange, istMomentRange, dayString, sessionRange } = require('../utils/dates');
const { membersOf, sessionSummary, listSessions } = require('../utils/session');


// ══════════════════════════════════════════════════════════════════════════════
// HOMEWORK CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const homeworkController = {
  create: async (req, res, next) => {
    try {
      const { Homework, Class } = req.tenantDb;
      const body = pick(req.body, ['title', 'description', 'classId', 'section', 'subject', 'dueDate']);
      if (!body.classId || !await Class.exists({ _id: body.classId })) return next(new AppError('Select a class', 400));
      const homework = await Homework.create({
        ...body,
        academicYear: req.body.academicYear || req.school.currentAcademicYear,
        assignedBy: req.user.profileId || req.user._id,
        teacherName: req.user.name,
        attachments: req.files?.map(f => ({ name: f.originalname, url: f.path, publicId: f.filename, fileType: f.mimetype })) || []
      });

      const recipientIds = await resolveClassRecipients(req.tenantDb, homework.classId, { students: true, guardians: true, section: homework.section });
      await notify(req.tenantDb, {
        title: `New Homework: ${homework.subject}`,
        message: `${homework.title} — due ${fmtDay(homework.dueDate)}`,
        type: 'homework',
        recipientIds,
        relatedId: homework._id,
        createdBy: req.user._id,
        createdByName: req.user.name,
        schoolId: req.schoolId
      });

      res.status(201).json({ success: true, message: 'Homework assigned', data: { homework } });
    } catch (err) { next(err); }
  },

  getAll: async (req, res, next) => {
    try {
      const { Homework, Student } = req.tenantDb;
      const { classId, section, subject, academicYear, studentId } = req.query;
      const { page, limit, skip } = paginate(req.query);
      const filter = {};

      const ids = await ownStudentIds(req);
      if (ids) {
        // Students and parents: active homework for their own class and section
        if (studentId) await assertStudentAccess(req, studentId);
        const kids = await Student.find({ _id: { $in: studentId ? [studentId] : ids }, status: 'active' }).select('class section').lean();
        if (!kids.length) return res.json({ success: true, data: { homeworks: [], pagination: pageInfo(0, page, limit) } });
        filter.$or = kids.map(k => ({ classId: k.class, section: { $in: [k.section || '', '', null] } }));
        filter.status = 'active';
        filter.dueDate = { $gte: todayKey() };
      } else {
        if (classId) filter.classId = classId;
        if (section) filter.section = section.toUpperCase();
        if (subject) filter.subject = subject;
        if (academicYear) filter.academicYear = academicYear;
        // Teachers see what they assigned; the admin sees everything
        if (!isAdmin(req.user)) filter.assignedBy = req.user.profileId;
      }

      const [rows, total] = await Promise.all([
        Homework.find(filter).populate('classId', 'name').sort(ids ? { dueDate: 1 } : { createdAt: -1 }).skip(skip).limit(limit).lean(),
        Homework.countDocuments(filter)
      ]);
      // Past its due date → shown as expired
      const homeworks = rows.map(h => (h.status === 'active' && h.dueDate < todayKey() ? { ...h, status: 'expired' } : h));
      res.json({ success: true, data: { homeworks, pagination: pageInfo(total, page, limit) } });
    } catch (err) { next(err); }
  },

  getById: async (req, res, next) => {
    try {
      const { Homework, Student } = req.tenantDb;
      const hw = await Homework.findById(req.params.id).populate('classId', 'name');
      const ids = await ownStudentIds(req);
      if (!hw || (ids && !await Student.exists({ _id: { $in: ids }, class: hw.classId?._id }))) return next(new AppError('Homework not found', 404));
      res.json({ success: true, data: { homework: hw } });
    } catch (err) { next(err); }
  },

  // Teachers can change only the homework they assigned
  update: async (req, res, next) => {
    try {
      const filter = { _id: req.params.id, ...(!isAdmin(req.user) && { assignedBy: req.user.profileId }) };
      const hw = await req.tenantDb.Homework.findOneAndUpdate(filter,
        pick(req.body, ['title', 'description', 'subject', 'section', 'dueDate', 'isEvaluated']), { new: true, runValidators: true });
      if (!hw) return next(new AppError('Homework not found', 404));
      res.json({ success: true, message: 'Homework updated', data: { homework: hw } });
    } catch (err) { next(err); }
  },

  delete: async (req, res, next) => {
    try {
      const filter = { _id: req.params.id, ...(!isAdmin(req.user) && { assignedBy: req.user.profileId }) };
      const hw = await req.tenantDb.Homework.findOneAndUpdate(filter, { status: 'cancelled' }, { new: true });
      if (!hw) return next(new AppError('Homework not found', 404));
      res.json({ success: true, message: 'Homework cancelled' });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// NOTICE BOARD CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const NOTICE_FIELDS = ['title', 'content', 'category', 'targetAudience', 'targetClasses', 'isAllClasses', 'publishDate', 'expiryDate', 'isPinned', 'attachments'];

const noticeBoardController = {
  create: async (req, res, next) => {
    try {
      const { NoticeBoard } = req.tenantDb;
      const body = pick(req.body, NOTICE_FIELDS);
      if (body.expiryDate === '') delete body.expiryDate;
      const notice = await NoticeBoard.create({
        ...body,
        createdBy: req.user._id,
        createdByName: req.user.name
      });

      // Map notice "audience" tags onto actual user roles
      const AUDIENCE_ROLE_MAP = {
        all: ['school_admin', 'teacher', 'parent', 'student', ...OFFICE_ROLES],
        students: ['student'],
        teachers: ['teacher'],
        parents: ['parent'],
        staff: ['teacher', 'school_admin', ...OFFICE_ROLES]
      };
      const roles = new Set();
      (notice.targetAudience || ['all']).forEach(a => (AUDIENCE_ROLE_MAP[a] || []).forEach(r => roles.add(r)));

      let recipientIds = [];
      // If the notice is scoped to specific classes (not all classes), narrow the
      // student/parent targeting down to just those classes' students & guardians.
      if (!notice.isAllClasses && notice.targetClasses && notice.targetClasses.length) {
        const wantsStudents = roles.has('student');
        const wantsParents = roles.has('parent');
        if (wantsStudents || wantsParents) {
          for (const classId of notice.targetClasses) {
            const ids = await resolveClassRecipients(req.tenantDb, classId, { students: wantsStudents, guardians: wantsParents });
            recipientIds.push(...ids);
          }
          roles.delete('student');
          roles.delete('parent');
        }
      }

      await notify(req.tenantDb, {
        title: `New Notice: ${notice.title}`,
        message: notice.content.length > 140 ? `${notice.content.slice(0, 140)}…` : notice.content,
        type: 'notice',
        priority: notice.category === 'urgent' ? 'high' : 'normal',
        recipientRoles: [...roles],
        recipientIds,
        relatedId: notice._id,
        createdBy: req.user._id,
        createdByName: req.user.name,
        schoolId: req.schoolId
      });

      res.status(201).json({ success: true, message: 'Notice published', data: { notice } });
    } catch (err) { next(err); }
  },

  getAll: async (req, res, next) => {
    try {
      const { NoticeBoard, Student } = req.tenantDb;
      const { category, audience, search } = req.query;
      const { page, limit, skip } = paginate(req.query);
      const today = todayKey();

      const and = [{ $or: [{ expiryDate: null }, { expiryDate: { $gte: today } }] }];
      const filter = { isActive: true, $and: and };
      if (category) filter.category = category;
      if (audience) filter.targetAudience = audience;
      if (search?.trim()) and.push({ title: searchRegex(search) });

      if (!isAdmin(req.user)) {
        const mine = { teacher: ['teachers', 'staff'], parent: ['parents'], student: ['students'] }[req.user.role] || ['staff'];
        filter.targetAudience = { $in: [...mine, 'all'] };
        filter.publishDate = { $lt: addDays(today, 1) }; // scheduled notices stay hidden until their day
        const ids = OFFICE_ROLES.includes(req.user.role) ? null : await ownStudentIds(req);
        if (ids) {
          const classes = await Student.distinct('class', { _id: { $in: ids } });
          and.push({ $or: [{ isAllClasses: { $ne: false } }, { targetClasses: { $in: classes } }] });
        }
      }

      const [notices, total] = await Promise.all([
        NoticeBoard.find(filter).sort({ isPinned: -1, publishDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
        NoticeBoard.countDocuments(filter)
      ]);
      res.json({ success: true, data: { notices, pagination: pageInfo(total, page, limit) } });
    } catch (err) { next(err); }
  },

  getById: async (req, res, next) => {
    try {
      const notice = await req.tenantDb.NoticeBoard.findOne({ _id: req.params.id, isActive: true }).lean();
      if (!notice) return next(new AppError('Notice not found', 404));
      res.json({ success: true, data: { notice } });
    } catch (err) { next(err); }
  },

  // Teachers can edit only their own notices
  update: async (req, res, next) => {
    try {
      const filter = { _id: req.params.id, ...(!isAdmin(req.user) && { createdBy: req.user._id }) };
      const notice = await req.tenantDb.NoticeBoard.findOneAndUpdate(filter, pick(req.body, NOTICE_FIELDS), { new: true, runValidators: true });
      if (!notice) return next(new AppError('Notice not found', 404));
      res.json({ success: true, message: 'Notice updated', data: { notice } });
    } catch (err) { next(err); }
  },

  delete: async (req, res, next) => {
    try {
      const notice = await req.tenantDb.NoticeBoard.findByIdAndUpdate(req.params.id, { isActive: false });
      if (!notice) return next(new AppError('Notice not found', 404));
      res.json({ success: true, message: 'Notice removed' });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// LEAVE CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const leaveController = {
  // The applicant always comes from the login, never from the request body
  apply: async (req, res, next) => {
    try {
      const { Leave, Student, Teacher } = req.tenantDb;
      const { role } = req.user;
      const body = pick(req.body, ['leaveType', 'reason']);
      const fromDate = dayKey(req.body.fromDate || NaN);
      const toDate = dayKey(req.body.toDate || NaN);
      if (!fromDate || !toDate) return next(new AppError('From and to dates are required', 400));
      if (toDate < fromDate) return next(new AppError('To date is before the from date', 400));
      if ((toDate - fromDate) / 86400000 > 180) return next(new AppError('Leave cannot be longer than 180 days', 400));

      const applicantType = role === 'teacher' ? 'teacher' : ['student', 'parent'].includes(role) ? 'student' : req.body.applicantType;
      const applicantId = ['student', 'teacher'].includes(role) ? req.user.profileId : (req.body.studentId || req.body.applicantId);
      if (applicantType === 'student') await assertStudentAccess(req, applicantId);
      const person = await (applicantType === 'teacher' ? Teacher : Student).findById(applicantId).lean();
      if (!person) return next(new AppError('Select who the leave is for', 400));

      const clash = await Leave.exists({ applicantId, status: { $in: ['pending', 'approved'] }, fromDate: { $lte: toDate }, toDate: { $gte: fromDate } });
      if (clash) return next(new AppError('There is already a leave request for these dates', 409));

      const leave = await Leave.create({
        ...body, fromDate, toDate, applicantType, applicantId, applicantName: fullName(person),
        classId: person.class, parentApproval: role === 'parent'
      });

      await notify(req.tenantDb, {
        title: 'New Leave Request',
        message: `${leave.applicantName} applied for ${leave.leaveType} leave (${leave.totalDays} day${leave.totalDays > 1 ? 's' : ''})`,
        type: 'leave',
        recipientRoles: leave.applicantType === 'student' ? ['school_admin', 'teacher'] : ['school_admin'],
        relatedId: leave._id,
        createdBy: req.user._id,
        createdByName: req.user.name,
        schoolId: req.schoolId
      });

      res.status(201).json({ success: true, message: 'Leave application submitted', data: { leave } });
    } catch (err) { next(err); }
  },

  getAll: async (req, res, next) => {
    try {
      const { Leave } = req.tenantDb;
      const { applicantType, status, applicantId, mine } = req.query;
      const { page, limit, skip } = paginate(req.query);
      const filter = {};
      if (applicantType) filter.applicantType = applicantType;
      if (status) filter.status = status;
      if (applicantId) filter.applicantId = applicantId;
      const range = req.oldSession && sessionRange(req.oldSession, req.school.academicStartMonth);
      if (range) filter.fromDate = { $gte: range.start, $lt: range.end };

      const ids = await ownStudentIds(req);
      if (ids) {
        if (applicantId) await assertStudentAccess(req, applicantId);
        else filter.applicantId = { $in: ids };
      } else if (req.user.role === 'teacher') {
        // Teachers: their own requests, or the students' requests
        if (mine === 'true') filter.applicantId = req.user.profileId;
        else filter.applicantType = 'student';
      }

      const [leaves, total] = await Promise.all([
        Leave.find(filter).populate('classId', 'name').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Leave.countDocuments(filter)
      ]);
      res.json({ success: true, data: { leaves, pagination: pageInfo(total, page, limit) } });
    } catch (err) { next(err); }
  },

  cancel: async (req, res, next) => {
    try {
      const { Leave } = req.tenantDb;
      const leave = await Leave.findById(req.params.id);
      if (!leave) return next(new AppError('Leave application not found', 404));
      if (req.user.role === 'teacher' && String(leave.applicantId) !== String(req.user.profileId)) return next(new AppError('You can cancel only your own leave', 403));
      if (!isStaff(req.user)) await assertStudentAccess(req, leave.applicantId);
      if (leave.status !== 'pending') return next(new AppError('Only a pending leave can be cancelled', 400));
      leave.status = 'cancelled';
      await leave.save();
      res.json({ success: true, message: 'Leave cancelled', data: { leave } });
    } catch (err) { next(err); }
  },

  approve: async (req, res, next) => {
    try {
      const { Leave, Student, Teacher } = req.tenantDb;
      const { status, rejectionReason } = req.body;
      if (!['approved', 'rejected'].includes(status)) return next(new AppError('Invalid status', 400));

      const filter = { _id: req.params.id, status: 'pending' };
      // Staff leave is decided by the admin only
      if (!isAdmin(req.user)) filter.applicantType = 'student';
      const leave = await Leave.findOneAndUpdate(filter, {
        status, rejectionReason,
        approvedBy: req.user._id,
        approvedByName: req.user.name || req.user.role,
        approvedByRole: req.user.role,
        approvedAt: new Date()
      }, { new: true });

      if (!leave) return next(new AppError('Leave application not found or already decided', 404));

      // Notify the applicant (and, for students, their guardians too)
      let recipientIds = [];
      if (leave.applicantType === 'student') {
        const student = await Student.findById(leave.applicantId).select('userId guardians').lean();
        if (student) {
          if (student.userId) recipientIds.push(student.userId);
          (student.guardians || []).forEach(g => g.userId && recipientIds.push(g.userId));
        }
      } else if (leave.applicantType === 'teacher') {
        const teacher = await Teacher.findById(leave.applicantId).select('userId').lean();
        if (teacher?.userId) recipientIds.push(teacher.userId);
      }

      await notify(req.tenantDb, {
        title: `Leave ${status === 'approved' ? 'Approved' : 'Rejected'}`,
        message: status === 'approved'
          ? `Your ${leave.leaveType} leave request (${fmtDay(leave.fromDate)} – ${fmtDay(leave.toDate)}) was approved.`
          : `Your ${leave.leaveType} leave request was rejected.${rejectionReason ? ` Reason: ${rejectionReason}` : ''}`,
        type: 'leave',
        priority: status === 'rejected' ? 'high' : 'normal',
        recipientIds,
        relatedId: leave._id,
        createdBy: req.user._id,
        createdByName: req.user.name,
        schoolId: req.schoolId
      });

      res.json({ success: true, message: `Leave ${status}`, data: { leave } });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// CLASS CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const cleanClass = (body, academicYear) => {
  const c = pick(body, ['name', 'numericName', 'sections', 'academicYear', 'classTeacher', 'subjects', 'capacity', 'order', 'isActive']);
  if (c.name) {
    c.name = c.name.trim();
    // "Class 5" → 5, used for sorting and for suggesting the next class
    const n = c.name.match(/\d+/);
    if (c.numericName === undefined && n) c.numericName = Number(n[0]);
  }
  if (c.sections) c.sections = [...new Set(c.sections.map(s => String(s).trim().toUpperCase()).filter(Boolean))];
  if (c.classTeacher === '') c.classTeacher = null;
  if (c.subjects) c.subjects = c.subjects.filter(s => s.name?.trim()).map(s => ({ ...s, name: s.name.trim(), teacherId: s.teacherId || undefined }));
  if (academicYear && !c.academicYear) c.academicYear = academicYear;
  return c;
};

const classController = {
  create: async (req, res, next) => {
    try {
      const { Class } = req.tenantDb;
      const cls = await Class.create(cleanClass(req.body, req.school.currentAcademicYear));
      res.status(201).json({ success: true, message: 'Class created', data: { class: cls } });
    } catch (err) {
      if (err.code === 11000) return next(new AppError(`${req.body.name} already exists for this academic year`, 409));
      next(err);
    }
  },

  sessions: async (req, res, next) => {
    try { res.json({ success: true, data: await listSessions(req) }); } catch (err) { next(err); }
  },

  // Copy every class to a new session, keeping sections, subjects and teachers
  rollover: async (req, res, next) => {
    try {
      const { Class } = req.tenantDb;
      const { fromYear, toYear } = req.body;
      if (!/^\d{4}-\d{4}$/.test(toYear || '') || fromYear === toYear) return next(new AppError('New academic year must look like 2027-2028', 400));
      const source = await Class.find({ academicYear: fromYear, isActive: true }).lean();
      if (!source.length) return next(new AppError(`No classes found in ${fromYear}`, 404));
      const have = new Set(await Class.distinct('name', { academicYear: toYear }));
      const copies = source.filter(c => !have.has(c.name))
        .map(c => ({ ...pick(c, ['name', 'numericName', 'sections', 'classTeacher', 'subjects', 'capacity', 'order']), academicYear: toYear }));
      if (copies.length) await Class.insertMany(copies);
      res.status(201).json({ success: true, message: `${copies.length} classes copied to ${toYear}`, data: { created: copies.length } });
    } catch (err) { next(err); }
  },

  getAll: async (req, res, next) => {
    try {
      const { Class, Student } = req.tenantDb;
      const { academicYear, isActive } = req.query;
      const filter = {};
      // No year given → the current session, so lists never mix two years' classes. 'all' → every year.
      if (academicYear !== 'all') filter.academicYear = academicYear || req.school.currentAcademicYear;
      filter.isActive = isActive === undefined ? true : isActive === 'true';

      const classes = await Class.find(filter)
        .populate('classTeacher', 'firstName lastName')
        .sort({ order: 1, numericName: 1 })
        .lean();

      // Add student count
      const classesWithCount = await Promise.all(
        classes.map(async (c) => {
          const old = c.academicYear < (req.school.realAcademicYear || req.school.currentAcademicYear);
          const studentCount = await Student.countDocuments(old ? membersOf(c.academicYear, { classId: c._id }) : { class: c._id, status: 'active' });
          return { ...c, studentCount };
        })
      );

      res.json({ success: true, data: { classes: classesWithCount } });
    } catch (err) { next(err); }
  },

  getById: async (req, res, next) => {
    try {
      const { Class } = req.tenantDb;
      const cls = await Class.findById(req.params.id)
        .populate('classTeacher', 'firstName lastName mobile photo')
        .lean();
      if (!cls) return next(new AppError('Class not found', 404));
      res.json({ success: true, data: { class: cls } });
    } catch (err) { next(err); }
  },

  update: async (req, res, next) => {
    try {
      const { Class } = req.tenantDb;
      const cls = await Class.findByIdAndUpdate(req.params.id, cleanClass(req.body), { new: true, runValidators: true });
      if (!cls) return next(new AppError('Class not found', 404));
      res.json({ success: true, message: 'Class updated', data: { class: cls } });
    } catch (err) { next(err); }
  },

  delete: async (req, res, next) => {
    try {
      const { Class, Student } = req.tenantDb;
      const n = await Student.countDocuments({ class: req.params.id, status: 'active' });
      if (n) return next(new AppError(`${n} active students are in this class. Move them first.`, 400));
      const cls = await Class.findByIdAndUpdate(req.params.id, { isActive: false });
      if (!cls) return next(new AppError('Class not found', 404));
      res.json({ success: true, message: 'Class deactivated' });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// TIMETABLE CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const timetableController = {
  // GET /api/timetable/my — students fetch their own class timetable without
  // the frontend needing to know classId ahead of time.
  getMyTimetable: async (req, res, next) => {
    try {
      const { Timetable, Student, Teacher } = req.tenantDb;

      let classId = null;
      let section = null;

      if (['student', 'parent'].includes(req.user.role)) {
        const ids = await ownStudentIds(req);
        const studentId = req.query.studentId || ids[0];
        await assertStudentAccess(req, studentId);
        const student = await Student.findById(studentId).select('class section').lean();
        classId = student?.class;
        section = student?.section;
      } else {
        return next(new AppError('Route only available for students and parents', 403));
      }

      if (!classId) {
        return res.json({ success: true, data: { timetable: null } });
      }

      const filter = { classId, academicYear: req.school.currentAcademicYear };
      if (section) filter.section = section.toUpperCase();
      // Try with section first; fall back to no section if nothing found
      let timetable = await Timetable.findOne(filter).lean();
      if (!timetable && section) {
        timetable = await Timetable.findOne({ classId, academicYear: filter.academicYear, section: { $in: [null, ''] } }).lean();
      }

      // Resolve teacher names
      if (timetable?.schedule) {
        const teacherIds = new Set();
        timetable.schedule.forEach(day =>
          (day.periods || []).forEach(p => { if (p.teacherId) teacherIds.add(p.teacherId.toString()); })
        );
        if (teacherIds.size > 0) {
          const teachers = await Teacher.find({ _id: { $in: [...teacherIds] } })
            .select('firstName lastName').lean();
          const teacherMap = {};
          teachers.forEach(t => { teacherMap[t._id.toString()] = `${t.firstName} ${t.lastName || ''}`.trim(); });
          timetable.schedule.forEach(day =>
            (day.periods || []).forEach(p => {
              if (p.teacherId && teacherMap[p.teacherId.toString()]) {
                p.teacherName = p.teacherName || teacherMap[p.teacherId.toString()];
              }
            })
          );
        }
      }

      res.json({ success: true, data: { timetable } });
    } catch (err) { next(err); }
  },

  // Every period of the logged-in teacher, across all classes
  getTeacherTimetable: async (req, res, next) => {
    try {
      const { Timetable } = req.tenantDb;
      const teacherId = isAdmin(req.user) ? req.query.teacherId : req.user.profileId;
      const rows = await Timetable.find({ academicYear: req.school.currentAcademicYear, 'schedule.periods.teacherId': teacherId })
        .populate('classId', 'name').lean();
      const days = {};
      rows.forEach(t => t.schedule.forEach(d => d.periods.forEach(p => {
        if (String(p.teacherId) !== String(teacherId)) return;
        (days[d.day] ||= []).push({ ...p, className: t.classId?.name, section: t.section });
      })));
      const schedule = Object.entries(days).map(([day, periods]) => ({ day, periods: periods.sort((a, b) => a.startTime.localeCompare(b.startTime)) }));
      res.json({ success: true, data: { timetable: { schedule } } });
    } catch (err) { next(err); }
  },

  create: async (req, res, next) => {
    try {
      const { Timetable, Teacher } = req.tenantDb;
      const { classId } = req.body;
      const section = (req.body.section || '').toUpperCase() || undefined;
      const academicYear = req.body.academicYear || req.school.currentAcademicYear;
      const teachers = new Map((await Teacher.find().select('firstName lastName').lean()).map(t => [String(t._id), fullName(t)]));

      const schedule = (req.body.schedule || []).filter(d => d.periods?.length).map(d => ({
        day: d.day,
        periods: [...d.periods].sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))).map((p, i) => {
          const teacherId = p.teacherId?._id || p.teacherId || undefined;
          return {
            ...pick(p, ['startTime', 'endTime', 'subject', 'isBreak', 'breakLabel']), periodNumber: i + 1,
            teacherId, teacherName: teacherId ? teachers.get(String(teacherId)) : p.teacherName
          };
        })
      }));

      for (const d of schedule) {
        d.periods.forEach((p, i) => {
          if (!p.startTime || !p.endTime || p.endTime <= p.startTime) throw new AppError(`${d.day}: end time must be after start time`, 400);
          if (i && p.startTime < d.periods[i - 1].endTime) throw new AppError(`${d.day}: ${p.startTime} overlaps the period ending at ${d.periods[i - 1].endTime}`, 400);
        });
      }

      // One teacher cannot be in two classes at the same time
      const key = { classId, section: section || { $in: [null, ''] }, academicYear };
      const mine = await Timetable.findOne(key);
      const others = await Timetable.find({ academicYear, isActive: true, ...(mine && { _id: { $ne: mine._id } }) }).populate('classId', 'name').lean();
      for (const d of schedule) for (const p of d.periods) {
        if (!p.teacherId) continue;
        for (const o of others) {
          const clash = o.schedule.find(x => x.day === d.day)?.periods.find(x =>
            String(x.teacherId) === String(p.teacherId) && x.startTime < p.endTime && p.startTime < x.endTime);
          if (clash) throw new AppError(`${p.teacherName} already teaches ${o.classId?.name}${o.section ? ` ${o.section}` : ''} on ${d.day} ${clash.startTime}-${clash.endTime}`, 409);
        }
      }

      const tt = mine || new Timetable({ classId, section, academicYear });
      tt.set({ schedule, createdBy: req.user._id });
      await tt.save();
      res.status(201).json({ success: true, message: 'Timetable saved', data: { timetable: tt } });
    } catch (err) { next(err); }
  },

  // Admin: every table of the session at once, for the class view, the teacher
  // view and the free periods
  overview: async (req, res, next) => {
    try {
      const { Timetable } = req.tenantDb;
      const rows = await Timetable.find({ academicYear: req.school.currentAcademicYear, isActive: true }).populate('classId', 'name isActive').lean();
      res.json({ success: true, data: { tables: rows.filter(t => t.classId?.isActive !== false && t.classId) } });
    } catch (err) { next(err); }
  },

  getByClass: async (req, res, next) => {
    try {
      const { Timetable, Teacher } = req.tenantDb;
      const { classId, section, academicYear } = req.query;
      const filter = {};
      if (classId) filter.classId = classId;
      filter.section = section ? section.toUpperCase() : { $in: [null, ''] }; // no section → the whole-class table only
      if (academicYear) filter.academicYear = academicYear;

      const timetable = await Timetable.findOne(filter).lean();

      // Manually resolve teacher names from teacherId refs (nested populate is
      // unreliable on deeply-nested subdocument arrays in older Mongoose builds)
      if (timetable?.schedule) {
        const teacherIds = new Set();
        timetable.schedule.forEach(day =>
          (day.periods || []).forEach(p => { if (p.teacherId) teacherIds.add(p.teacherId.toString()); })
        );
        if (teacherIds.size > 0) {
          const teachers = await Teacher.find({ _id: { $in: [...teacherIds] } })
            .select('firstName lastName').lean();
          const teacherMap = {};
          teachers.forEach(t => { teacherMap[t._id.toString()] = `${t.firstName} ${t.lastName || ''}`.trim(); });
          timetable.schedule.forEach(day =>
            (day.periods || []).forEach(p => {
              if (p.teacherId && teacherMap[p.teacherId.toString()]) {
                p.teacherName = p.teacherName || teacherMap[p.teacherId.toString()];
                p.teacherId = { _id: p.teacherId, firstName: teachers.find(t => t._id.toString() === p.teacherId.toString())?.firstName, lastName: teachers.find(t => t._id.toString() === p.teacherId.toString())?.lastName };
              }
            })
          );
        }
      }

      res.json({ success: true, data: { timetable } });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// ACCOUNTING CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const EXPENSE_FIELDS = ['title', 'category', 'amount', 'date', 'paymentMode', 'paidTo', 'description', 'billNumber'];

const accountingController = {
  createExpense: async (req, res, next) => {
    try {
      const body = pick(req.body, EXPENSE_FIELDS);
      if (!(Number(body.amount) > 0)) return next(new AppError('Enter a valid amount', 400));
      const date = dayKey(body.date || todayKey());
      const expense = await req.tenantDb.Expense.create({
        ...body, title: body.title || body.description, date, month: dayString(date).slice(0, 7),
        academicYear: req.body.academicYear || req.school.currentAcademicYear, createdBy: req.user._id
      });
      res.status(201).json({ success: true, message: 'Expense recorded', data: { expense } });
    } catch (err) { next(err); }
  },

  // Salary entries come from payroll and stay in step with it
  updateExpense: async (req, res, next) => {
    try {
      const expense = await req.tenantDb.Expense.findById(req.params.id);
      if (!expense) return next(new AppError('Expense not found', 404));
      if (await req.tenantDb.Teacher.exists({ 'salaryRecords.expenseId': expense._id })) return next(new AppError('This entry was created by payroll and cannot be edited', 400));
      const body = pick(req.body, EXPENSE_FIELDS);
      if (body.amount !== undefined && !(Number(body.amount) > 0)) return next(new AppError('Enter a valid amount', 400));
      if (body.date) { body.date = dayKey(body.date); expense.month = dayString(body.date).slice(0, 7); }
      expense.set(body);
      await expense.save();
      res.json({ success: true, message: 'Expense updated', data: { expense } });
    } catch (err) { next(err); }
  },

  deleteExpense: async (req, res, next) => {
    try {
      const { Expense, Teacher } = req.tenantDb;
      if (await Teacher.exists({ 'salaryRecords.expenseId': req.params.id })) return next(new AppError('This entry was created by payroll and cannot be deleted', 400));
      const expense = await Expense.findByIdAndDelete(req.params.id);
      if (!expense) return next(new AppError('Expense not found', 404));
      res.json({ success: true, message: 'Expense deleted' });
    } catch (err) { next(err); }
  },

  getAllExpenses: async (req, res, next) => {
    try {
      const { Expense } = req.tenantDb;
      const { month, category } = req.query;
      const academicYear = req.query.academicYear || (!month && req.oldSession);
      const { page, limit, skip } = paginate(req.query);
      const filter = { ...(month && { month }), ...(category && { category }), ...(academicYear && { academicYear }) };
      const [expenses, total, sum] = await Promise.all([
        Expense.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
        Expense.countDocuments(filter),
        Expense.aggregate([{ $match: filter }, { $group: { _id: null, t: { $sum: '$amount' } } }])
      ]);
      res.json({ success: true, data: { expenses, totalAmount: round2(sum[0]?.t || 0), pagination: pageInfo(total, page, limit) } });
    } catch (err) { next(err); }
  },

  // Income is counted on the date money was received, expenses on the date paid
  getFinancialSummary: async (req, res, next) => {
    try {
      const { Expense, FeePayment } = req.tenantDb;
      const { month } = req.query;
      const academicYear = req.query.academicYear || (!month && req.oldSession);
      const range = month && monthRange(month);
      if (month && !range) return next(new AppError('Month must look like 2026-12', 400));
      const expFilter = { ...(academicYear && { academicYear }), ...(month && { month }) };
      const feeFilter = academicYear ? { academicYear } : {};
      const paidFilter = {
        'paymentHistory.isCancelled': { $ne: true }, 'paymentHistory.isRefund': { $ne: true },
        ...(range && { 'paymentHistory.paymentDate': istMomentRange(range.start, addDays(range.end, -1)) })
      };

      const [expenseByMonth, expenseByCategory, incomeByMonth, due] = await Promise.all([
        Expense.aggregate([{ $match: expFilter }, { $group: { _id: '$month', totalExpense: { $sum: '$amount' } } }, { $sort: { _id: 1 } }]),
        Expense.aggregate([{ $match: expFilter }, { $group: { _id: '$category', total: { $sum: '$amount' } } }, { $sort: { total: -1 } }]),
        FeePayment.aggregate([
          { $match: feeFilter }, { $unwind: '$paymentHistory' }, { $match: paidFilter },
          { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paymentHistory.paymentDate', timezone: 'Asia/Kolkata' } }, totalIncome: { $sum: '$paymentHistory.amount' } } },
          { $sort: { _id: 1 } }
        ]),
        FeePayment.aggregate([{ $match: { ...feeFilter, ...(req.oldSession && { academicYear: req.oldSession }) } }, { $group: { _id: null, due: { $sum: '$dueAmount' } } }])
      ]);

      const totalExpense = round2(expenseByMonth.reduce((s, e) => s + e.totalExpense, 0));
      const totalIncome = round2(incomeByMonth.reduce((s, e) => s + e.totalIncome, 0));
      res.json({
        success: true,
        data: {
          totalIncome, totalExpense, netProfit: round2(totalIncome - totalExpense), totalDue: round2(due[0]?.due || 0),
          monthlyExpenses: expenseByMonth, monthlyIncome: incomeByMonth, expenseByCategory
        }
      });
    } catch (err) { next(err); }
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// DASHBOARD CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

const dashboardController = {
  getSchoolAdminDashboard: async (req, res, next) => {
    try {
      const { Student, Teacher, Attendance, FeePayment, NoticeBoard, Leave, Class, Enquiry, CalendarEvent, BookIssue } = req.tenantDb;
      const today = todayKey();
      const academicYear = req.school.currentAcademicYear;
      if (req.oldSession) return res.json({ success: true, data: { session: await sessionSummary(req) } });
      await refreshOverdue(FeePayment);

      const [
        totalStudents, totalTeachers, registers, fees, todayFees, pendingFees, recentAdmissions,
        pendingLeaves, recentNotices, classes, followUps, holiday, upcoming, overdueBooks, birthdays
      ] = await Promise.all([
        Student.countDocuments({ status: 'active' }),
        Teacher.countDocuments({ status: 'active' }),
        Attendance.find({ date: today }).lean(),
        FeePayment.aggregate([
          { $match: { academicYear } },
          { $group: { _id: null, collected: { $sum: '$paidAmount' }, due: { $sum: '$dueAmount' }, total: { $sum: { $subtract: [{ $add: ['$totalAmount', { $ifNull: ['$lateFee', 0] }] }, { $add: ['$discount', { $ifNull: ['$scholarship', 0] }] }] } } } }
        ]),
        FeePayment.aggregate([
          { $unwind: '$paymentHistory' },
          { $match: { 'paymentHistory.paymentDate': istMomentRange(today, today), 'paymentHistory.isCancelled': { $ne: true }, 'paymentHistory.isRefund': { $ne: true } } },
          { $group: { _id: null, total: { $sum: '$paymentHistory.amount' } } }
        ]),
        FeePayment.countDocuments({ status: 'overdue' }),
        Student.find({ status: 'active' }).sort({ createdAt: -1 }).limit(5).populate('class', 'name').lean(),
        Leave.countDocuments({ status: 'pending' }),
        NoticeBoard.find({ isActive: true }).sort({ publishDate: -1 }).limit(5).lean(),
        Class.find({ academicYear, isActive: true }).select('name sections').lean(),
        Enquiry.countDocuments({ status: { $nin: ['admitted', 'closed'] }, followUpDate: { $lte: today } }),
        CalendarEvent.findOne({ type: 'holiday', startDate: { $lte: today }, endDate: { $gte: today } }).lean(),
        CalendarEvent.find({ endDate: { $gte: today } }).sort({ startDate: 1 }).limit(5).lean(),
        BookIssue.countDocuments({ status: 'issued', dueDate: { $lt: today } }),
        Student.find({
          status: 'active',
          $expr: { $and: [
            { $eq: [{ $dayOfMonth: '$dateOfBirth' }, today.getUTCDate()] },
            { $eq: [{ $month: '$dateOfBirth' }, today.getUTCMonth() + 1] }
          ] }
        }).select('firstName lastName section class').populate('class', 'name').limit(20).lean()
      ]);

      const statuses = registers.flatMap(a => a.records.map(r => r.status));
      const present = statuses.filter(s => s === 'present' || s === 'late').length;
      const marked = new Set(registers.map(a => `${a.classId}|${a.section || ''}`));
      const occupied = await Student.aggregate([
        { $match: { status: 'active', class: { $in: classes.map(c => c._id) } } }, { $group: { _id: { c: '$class', s: '$section' } } }
      ]);
      const names = new Map(classes.map(c => [String(c._id), c.name]));
      const notMarked = holiday ? [] : occupied
        .filter(o => !marked.has(`${o._id.c}|${o._id.s || ''}`))
        .map(o => `${names.get(String(o._id.c))}${o._id.s ? ` ${o._id.s}` : ''}`).sort();

      res.json({
        success: true,
        data: {
          stats: {
            totalStudents, totalTeachers, pendingFees, pendingLeaves, followUps, overdueBooks,
            collectedToday: round2(todayFees[0]?.total || 0),
            todayAttendance: {
              present, absent: statuses.length - present, total: statuses.length, classesMarked: registers.length,
              attendancePercentage: statuses.length ? round2(present / statuses.length * 100) : 0
            },
            feeCollection: fees[0] || { collected: 0, due: 0, total: 0 }
          },
          holiday: holiday?.title || null, notMarked, upcoming, recentAdmissions, recentNotices,
          birthdays: birthdays.map(s => ({ name: fullName(s), className: `${s.class?.name || ''} ${s.section || ''}`.trim() }))
        }
      });
    } catch (err) { next(err); }
  },

  // Office staff: only the numbers their own pages already show
  getOfficeDashboard: async (req, res, next) => {
    try {
      const { FeePayment, Expense, Teacher, BookIssue, Book, Enquiry, Visitor, GatePass, Ticket, TransportRoute, Student, NoticeBoard } = req.tenantDb;
      const today = todayKey();
      const month = dayString(today).slice(0, 7);
      const card = (label, value, to, money) => ({ label, value, to, ...(money && { money: true }) });
      const sum = async (p) => round2((await p)[0]?.t || 0);
      let cards = [];
      if (req.user.role === 'accountant') {
        await refreshOverdue(FeePayment);
        cards = [
          card('Fees received today', await sum(FeePayment.aggregate([
            { $unwind: '$paymentHistory' },
            { $match: { 'paymentHistory.paymentDate': istMomentRange(today, today), 'paymentHistory.isCancelled': { $ne: true }, 'paymentHistory.isRefund': { $ne: true } } },
            { $group: { _id: null, t: { $sum: '$paymentHistory.amount' } } }
          ])), '/admin/fees', true),
          card('Overdue fees', await sum(FeePayment.aggregate([{ $match: { status: 'overdue' } }, { $group: { _id: null, t: { $sum: '$dueAmount' } } }])), '/admin/fees', true),
          card('Expenses this month', await sum(Expense.aggregate([{ $match: { month } }, { $group: { _id: null, t: { $sum: '$amount' } } }])), '/admin/accounting', true),
          card('Salaries to pay', await sum(Teacher.aggregate([{ $unwind: '$salaryRecords' }, { $match: { 'salaryRecords.status': 'pending' } }, { $group: { _id: null, t: { $sum: 1 } } }])), '/admin/payroll')
        ];
      } else if (req.user.role === 'librarian') {
        cards = [
          card('Books', await Book.countDocuments({ isActive: true }), '/admin/library'),
          card('Books issued', await BookIssue.countDocuments({ status: 'issued' }), '/admin/library'),
          card('Overdue books', await BookIssue.countDocuments({ status: 'issued', dueDate: { $lt: today } }), '/admin/library')
        ];
      } else if (req.user.role === 'receptionist') {
        cards = [
          card('Visitors inside', await Visitor.countDocuments({ checkOut: null }), '/admin/front-desk'),
          card('Gate passes waiting', await GatePass.countDocuments({ status: 'waiting' }), '/admin/front-desk'),
          card('Open requests', await Ticket.countDocuments({ status: { $in: ['open', 'in_progress'] } }), '/admin/helpdesk'),
          card('Admission follow-ups', await Enquiry.countDocuments({ status: { $nin: ['admitted', 'closed'] }, followUpDate: { $lte: today } }), '/admin/admissions')
        ];
      } else {
        cards = [
          card('Routes', await TransportRoute.countDocuments({ isActive: true }), '/admin/transport'),
          card('Students using transport', await Student.countDocuments({ status: 'active', 'transport.routeId': { $ne: null } }), '/admin/transport')
        ];
      }
      const notices = await NoticeBoard.find({ isActive: true, targetAudience: { $in: ['staff', 'all'] }, publishDate: { $lt: addDays(today, 1) } }).sort({ publishDate: -1 }).limit(5).select('title publishDate').lean();
      res.json({ success: true, data: { cards, notices } });
    } catch (err) { next(err); }
  },

  getTeacherDashboard: async (req, res, next) => {
    try {
      const { Homework, NoticeBoard, Attendance, Leave } = req.tenantDb;
      const teacherId = req.user.profileId;
      const today = todayKey();

      const [homeworks, notices, pendingLeaves, todayAttendance] = await Promise.all([
        Homework.find({ assignedBy: teacherId, status: 'active', dueDate: { $gte: today } }).sort({ dueDate: 1 }).limit(5).lean(),
        NoticeBoard.find({ isActive: true, targetAudience: { $in: ['teachers', 'all'] } }).sort({ publishDate: -1 }).limit(5).lean(),
        Leave.countDocuments({ status: 'pending', applicantType: 'student' }),
        Attendance.find({ markedBy: teacherId, date: today }).lean()
      ]);

      res.json({ success: true, data: { homeworks, notices, pendingLeaves, todayMarked: todayAttendance.length } });
    } catch (err) { next(err); }
  },

  getStudentDashboard: async (req, res, next) => {
    try {
      const { FeePayment, Homework, Result, NoticeBoard, Student } = req.tenantDb;
      const studentId = req.user.profileId;

      // Get student's class first
      const student = await Student.findById(studentId).lean();
      if (!student) return next(new AppError('Your student record was not found. Please contact the school office.', 404));
      const homeworkFilter = {
        status: 'active', dueDate: { $gte: todayKey() },
        classId: student.class, section: { $in: [student.section || '', '', null] }
      };

      const [fees, homeworks, results, notices] = await Promise.all([
        FeePayment.find({ studentId, status: { $in: ['pending', 'partial', 'overdue'] }, dueAmount: { $gt: 0 } }).lean(),
        Homework.find(homeworkFilter).sort({ dueDate: 1 }).limit(5).lean(),
        Result.find({ studentId, isPublished: true }).sort({ createdAt: -1 }).limit(5).lean(),
        NoticeBoard.find({ isActive: true, targetAudience: { $in: ['students', 'all'] } }).sort({ publishDate: -1 }).limit(3).lean()
      ]);

      const pendingFeeAmount = fees.reduce((s, f) => s + f.dueAmount, 0);

      res.json({ success: true, data: { pendingFees: fees.length, pendingFeeAmount, homeworks, results, notices } });
    } catch (err) { next(err); }
  }
};

module.exports = {
  homeworkController,
  noticeBoardController,
  leaveController,
  classController,
  timetableController,
  accountingController,
  dashboardController
};
