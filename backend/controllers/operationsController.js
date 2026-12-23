'use strict';

// Admissions, calendar, library and transport
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const School = require('../models/global/School');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const { ownStudentIds, isAdmin, OFFICE_ROLES } = require('../utils/access');
const { searchRegex, pick, paginate, pageInfo, round2, fullName } = require('../utils/helpers');
const { subscriptionState } = require('../utils/subscription');
const { nextSeq, yy } = require('../utils/counter');
const { dayKey, todayKey, addDays, fmtDay, DAY_MS } = require('../utils/dates');
const { buildInstalments, studentFields } = require('../services/feeService');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };
const ok = (res, data, message, code = 200) => res.status(code).json({ success: true, ...(message && { message }), data });
const need = (doc, what) => { if (!doc) throw new AppError(`${what} not found`, 404); return doc; };

// ══════════════════════════════════════════════════════════════════════════════
// ADMISSION ENQUIRIES
// ══════════════════════════════════════════════════════════════════════════════
const ENQUIRY_FIELDS = ['studentName', 'gender', 'dateOfBirth', 'classSought', 'previousSchool', 'guardianName', 'relation', 'mobile', 'email', 'address'];
const blanksOut = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null));

const createEnquiry = async (tenantDb, school, body, extra) => {
  const seq = await nextSeq(tenantDb.Enquiry.db, `enquiry-${yy()}`);
  return tenantDb.Enquiry.create({
    ...blanksOut(pick(body, ENQUIRY_FIELDS)), ...extra,
    academicYear: school.currentAcademicYear, enquiryNumber: `ENQ${yy()}${String(seq).padStart(4, '0')}`
  });
};

const enquiries = {
  list: wrap(async (req, res) => {
    const { Enquiry } = req.tenantDb;
    const { status, search, due } = req.query;
    const { page, limit, skip } = paginate(req.query);
    const filter = {};
    if (status) filter.status = status;
    if (due === 'true') { filter.followUpDate = { $lte: todayKey() }; filter.status = { $nin: ['admitted', 'closed'] }; }
    if (search?.trim()) {
      const rx = searchRegex(search);
      filter.$or = [{ studentName: rx }, { guardianName: rx }, { mobile: rx }, { enquiryNumber: rx }];
    }
    const [items, total, counts] = await Promise.all([
      Enquiry.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Enquiry.countDocuments(filter),
      Enquiry.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);
    ok(res, { enquiries: items, counts: Object.fromEntries(counts.map(c => [c._id, c.n])), pagination: pageInfo(total, page, limit) });
  }),

  get: wrap(async (req, res) => ok(res, { enquiry: need(await req.tenantDb.Enquiry.findById(req.params.id).lean(), 'Enquiry') })),

  create: wrap(async (req, res) => {
    const enquiry = await createEnquiry(req.tenantDb, req.school, req.body, {
      source: req.body.source || 'walk_in', createdBy: req.user._id,
      ...(req.body.followUpDate && { followUpDate: dayKey(req.body.followUpDate) }),
      ...(req.body.note?.trim() && { notes: [{ text: req.body.note.trim(), byName: req.user.name }] })
    });
    ok(res, { enquiry }, `Enquiry ${enquiry.enquiryNumber} saved`, 201);
  }),

  update: wrap(async (req, res, next) => {
    const enquiry = need(await req.tenantDb.Enquiry.findById(req.params.id), 'Enquiry');
    const body = pick(req.body, [...ENQUIRY_FIELDS, 'source', 'status']);
    if (body.status === 'admitted' && enquiry.status !== 'admitted') return next(new AppError('Use "Admit" to turn this enquiry into a student', 400));
    ['gender', 'dateOfBirth'].forEach(k => { if (body[k] === '') body[k] = undefined; });
    enquiry.set(body);
    if (req.body.followUpDate !== undefined) enquiry.followUpDate = req.body.followUpDate ? dayKey(req.body.followUpDate) : undefined;
    if (req.body.note?.trim()) enquiry.notes.push({ text: req.body.note.trim(), byName: req.user.name });
    await enquiry.save();
    ok(res, { enquiry }, 'Enquiry updated');
  })
};

// Online admission form — no login
const publicForm = {
  school: wrap(async (req, res) => {
    const school = need(await School.findOne({ schoolCode: String(req.params.code).toUpperCase(), status: 'active' })
      .select('name logo address phone email onlineAdmissionsOpen currentAcademicYear').lean(), 'School');
    const { onlineAdmissionsOpen, _id, ...info } = school;
    ok(res, { school: info, open: !!onlineAdmissionsOpen });
  }),

  apply: wrap(async (req, res, next) => {
    const { getTenantConnection } = require('../config/database');
    const getTenantModels = require('../models/tenant/index');
    const school = need(await School.findOne({ schoolCode: String(req.params.code).toUpperCase(), status: 'active' }).select('+dbUri').lean(), 'School');
    if (subscriptionState(school).locked) return next(new AppError('Online admissions are closed. Please contact the school.', 403));
    if (!school.onlineAdmissionsOpen) return next(new AppError('Online admissions are closed. Please contact the school.', 403));
    if (req.body.website) return ok(res, { enquiryNumber: 'OK' }, 'Application received', 201); // hidden field, filled only by bots
    const body = Object.fromEntries(ENQUIRY_FIELDS.map(k => [k, typeof req.body[k] === 'string' ? req.body[k] : undefined]));
    const tenantDb = getTenantModels(await getTenantConnection(school._id, school.dbUri));
    const enquiry = await createEnquiry(tenantDb, school, body, { source: 'website' });
    await notify(tenantDb, {
      title: 'New Online Application', message: `${enquiry.studentName} applied for ${enquiry.classSought}. Mobile: ${enquiry.mobile}`,
      type: 'admission', recipientRoles: ['school_admin', 'receptionist'], relatedId: enquiry._id, schoolId: String(school._id)
    });
    ok(res, { enquiryNumber: enquiry.enquiryNumber }, 'Application received', 201);
  })
};

// ══════════════════════════════════════════════════════════════════════════════
// CALENDAR
// ══════════════════════════════════════════════════════════════════════════════
const calendarBody = (body) => {
  const out = pick(body, ['title', 'type', 'description']);
  out.startDate = dayKey(body.startDate || NaN);
  out.endDate = dayKey(body.endDate || body.startDate || NaN);
  if (!out.startDate || !out.endDate) throw new AppError('Date is required', 400);
  if (out.endDate < out.startDate) throw new AppError('End date is before the start date', 400);
  return out;
};

const calendar = {
  list: wrap(async (req, res) => {
    const { from, to } = req.query;
    const filter = {};
    if (from) filter.endDate = { $gte: dayKey(from) };
    if (to) filter.startDate = { $lte: dayKey(to) };
    ok(res, { events: await req.tenantDb.CalendarEvent.find(filter).sort({ startDate: 1 }).limit(500).lean() });
  }),
  create: wrap(async (req, res) => {
    const event = await req.tenantDb.CalendarEvent.create({ ...calendarBody(req.body), createdBy: req.user._id });
    if (req.body.notifyAll) {
      const same = +event.startDate === +event.endDate;
      await notify(req.tenantDb, {
        title: `${event.type === 'holiday' ? 'Holiday' : 'Event'}: ${event.title}`,
        message: `${fmtDay(event.startDate)}${same ? '' : ` to ${fmtDay(event.endDate)}`}${event.description ? `. ${event.description}` : ''}`,
        recipientRoles: ['teacher', 'parent', 'student', ...OFFICE_ROLES], relatedId: event._id,
        createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }
    ok(res, { event }, 'Added to the calendar', 201);
  }),
  update: wrap(async (req, res) => {
    const event = need(await req.tenantDb.CalendarEvent.findByIdAndUpdate(req.params.id, calendarBody(req.body), { new: true, runValidators: true }), 'Event');
    ok(res, { event }, 'Event updated');
  }),
  remove: wrap(async (req, res) => {
    need(await req.tenantDb.CalendarEvent.findByIdAndDelete(req.params.id), 'Event');
    ok(res, null, 'Event removed');
  })
};

// ══════════════════════════════════════════════════════════════════════════════
// LIBRARY
// ══════════════════════════════════════════════════════════════════════════════
const BOOK_FIELDS = ['title', 'author', 'isbn', 'accessionNumber', 'category', 'publisher', 'shelf', 'price', 'totalCopies'];
const fineFor = (issue, on) => Math.max(0, Math.round((on - issue.dueDate) / DAY_MS)) * (issue.finePerDay || 0);

const library = {
  books: wrap(async (req, res) => {
    const { Book } = req.tenantDb;
    const { page, limit, skip } = paginate(req.query);
    const filter = { isActive: true };
    if (req.query.search?.trim()) {
      const rx = searchRegex(req.query.search);
      filter.$or = [{ title: rx }, { author: rx }, { isbn: rx }, { accessionNumber: rx }, { category: rx }];
    }
    const [books, total] = await Promise.all([Book.find(filter).sort({ title: 1 }).skip(skip).limit(limit).lean(), Book.countDocuments(filter)]);
    ok(res, { books, pagination: pageInfo(total, page, limit) });
  }),
  createBook: wrap(async (req, res) => {
    const { Book } = req.tenantDb;
    const body = blanksOut(pick(req.body, BOOK_FIELDS));
    if (!body.accessionNumber) body.accessionNumber = `LIB${String(await nextSeq(Book.db, 'book')).padStart(5, '0')}`;
    const book = await Book.create({ ...body, availableCopies: body.totalCopies || 1 });
    ok(res, { book }, 'Book added', 201);
  }),
  updateBook: wrap(async (req, res, next) => {
    const { Book, BookIssue } = req.tenantDb;
    const book = need(await Book.findById(req.params.id), 'Book');
    const out = await BookIssue.countDocuments({ bookId: book._id, status: 'issued' });
    const body = pick(req.body, BOOK_FIELDS);
    if (!body.accessionNumber) delete body.accessionNumber;
    if (body.totalCopies !== undefined) {
      if (Number(body.totalCopies) < Math.max(1, out)) return next(new AppError(`${out} copies are issued, so total copies cannot be less`, 400));
      book.availableCopies = Number(body.totalCopies) - out;
    }
    book.set(body);
    await book.save();
    ok(res, { book }, 'Book updated');
  }),
  removeBook: wrap(async (req, res, next) => {
    const { Book, BookIssue } = req.tenantDb;
    if (await BookIssue.exists({ bookId: req.params.id, status: 'issued' })) return next(new AppError('A copy is still issued. Take it back first.', 400));
    need(await Book.findByIdAndUpdate(req.params.id, { isActive: false }), 'Book');
    ok(res, null, 'Book removed');
  }),

  issues: wrap(async (req, res) => {
    const { BookIssue } = req.tenantDb;
    const { status, overdue, search } = req.query;
    const { page, limit, skip } = paginate(req.query);
    const today = todayKey();
    const filter = {};
    if (status) filter.status = status;
    if (overdue === 'true') { filter.status = 'issued'; filter.dueDate = { $lt: today }; }
    if (search?.trim()) { const rx = searchRegex(search); filter.$or = [{ borrowerName: rx }, { bookTitle: rx }, { borrowerCode: rx }, { accessionNumber: rx }]; }

    const manages = isAdmin(req.user) || req.user.role === 'librarian';
    const ids = manages ? null : await ownStudentIds(req); // families: their own books
    if (ids) filter.borrowerId = { $in: ids };
    else if (!manages) filter.borrowerId = req.user.profileId;

    const [issues, total] = await Promise.all([
      BookIssue.find(filter).sort({ status: 1, dueDate: 1 }).skip(skip).limit(limit).lean(), BookIssue.countDocuments(filter)
    ]);
    ok(res, {
      issues: issues.map(i => (i.status === 'issued' ? { ...i, fine: fineFor(i, today), isOverdue: i.dueDate < today } : i)),
      pagination: pageInfo(total, page, limit)
    });
  }),
  issue: wrap(async (req, res, next) => {
    const { Book, BookIssue, Student, Teacher } = req.tenantDb;
    const { bookId, borrowerId, borrowerType } = req.body;
    if (!mongoose.isValidObjectId(bookId) || !mongoose.isValidObjectId(borrowerId)) return next(new AppError('Select a book and a borrower', 400));
    const person = need(borrowerType === 'teacher'
      ? await Teacher.findOne({ _id: borrowerId, status: 'active' }).lean()
      : await Student.findOne({ _id: borrowerId, status: 'active' }).populate('class', 'name').lean(), 'Borrower');
    if (await BookIssue.exists({ bookId, borrowerId, status: 'issued' })) return next(new AppError(`${fullName(person)} already has this book`, 409));
    const issueDate = todayKey();
    const dueDate = req.body.dueDate ? dayKey(req.body.dueDate) : addDays(issueDate, req.school.libraryLoanDays || 14);
    if (dueDate < issueDate) return next(new AppError('Due date cannot be in the past', 400));

    // Atomic, so the last copy cannot be issued twice
    const book = await Book.findOneAndUpdate({ _id: bookId, isActive: true, availableCopies: { $gt: 0 } }, { $inc: { availableCopies: -1 } }, { new: true });
    if (!book) return next(new AppError('No copy of this book is available', 400));
    try {
      const issue = await BookIssue.create({
        bookId, bookTitle: book.title, accessionNumber: book.accessionNumber,
        borrowerType: borrowerType === 'teacher' ? 'teacher' : 'student', borrowerId, borrowerName: fullName(person),
        borrowerCode: person.admissionNumber || person.employeeId,
        className: person.class ? `${person.class.name || ''} ${person.section || ''}`.trim() : undefined,
        issueDate, dueDate, finePerDay: req.school.libraryFinePerDay ?? 2, issuedBy: req.user._id
      });
      ok(res, { issue }, `Issued to ${fullName(person)}`, 201);
    } catch (err) {
      await Book.updateOne({ _id: bookId }, { $inc: { availableCopies: 1 } });
      throw err;
    }
  }),
  returnBook: wrap(async (req, res, next) => {
    const { Book, BookIssue } = req.tenantDb;
    const lost = !!req.body.lost;
    const before = need(await BookIssue.findById(req.params.id).lean(), 'Issue record');
    const book = await Book.findById(before.bookId).lean();
    const fine = req.body.fine !== undefined && req.body.fine !== ''
      ? Math.max(0, Number(req.body.fine) || 0)
      : fineFor(before, todayKey()) + (lost ? (book?.price || 0) : 0);
    const issue = await BookIssue.findOneAndUpdate({ _id: before._id, status: 'issued' },
      { status: lost ? 'lost' : 'returned', returnDate: todayKey(), fine: round2(fine), finePaid: fine === 0 || !!req.body.finePaid }, { new: true });
    if (!issue) return next(new AppError('This book was already returned', 400));
    // A lost copy leaves the stock
    await Book.updateOne({ _id: issue.bookId }, { $inc: lost ? { totalCopies: -1 } : { availableCopies: 1 } });
    ok(res, { issue }, lost ? 'Marked as lost' : fine ? `Returned. Fine: ₹${fine}` : 'Book returned');
  }),
  payFine: wrap(async (req, res) => {
    const issue = need(await req.tenantDb.BookIssue.findOneAndUpdate({ _id: req.params.id, finePaid: false, status: { $ne: 'issued' } }, { finePaid: true }, { new: true }), 'Unpaid fine');
    ok(res, { issue }, 'Fine marked as paid');
  }),
  remind: wrap(async (req, res) => {
    const { BookIssue } = req.tenantDb;
    const rows = await BookIssue.find({ status: 'issued', borrowerType: 'student', dueDate: { $lt: todayKey() } }).lean();
    for (const i of rows) {
      await notify(req.tenantDb, {
        title: 'Library Book Overdue', message: `"${i.bookTitle}" was due on ${fmtDay(i.dueDate)}. Please return it.`, type: 'library',
        recipientIds: await resolveStudentRecipients(req.tenantDb, [i.borrowerId], { students: true, guardians: true }),
        relatedId: i._id, createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId
      });
    }
    ok(res, { sent: rows.length }, `Reminder sent for ${rows.length} book(s)`);
  })
};

// ══════════════════════════════════════════════════════════════════════════════
// TRANSPORT
// ══════════════════════════════════════════════════════════════════════════════
const routeBody = (body) => {
  const out = pick(body, ['name', 'vehicleNumber', 'driverName', 'driverMobile', 'capacity', 'stops', 'isActive']);
  if (out.stops) {
    out.stops = out.stops.filter(s => s.name?.trim()).map(s => ({ ...pick(s, ['_id', 'pickupTime', 'dropTime']), name: s.name.trim(), monthlyFee: Number(s.monthlyFee) || 0 }));
    const names = out.stops.map(s => s.name.toLowerCase());
    if (new Set(names).size !== names.length) throw new AppError('Two stops have the same name', 400);
  }
  return out;
};

const transport = {
  list: wrap(async (req, res) => {
    const { TransportRoute, Student } = req.tenantDb;
    const [routes, counts] = await Promise.all([
      TransportRoute.find({ isActive: true }).sort({ name: 1 }).lean(),
      Student.aggregate([{ $match: { status: 'active', 'transport.routeId': { $ne: null } } }, { $group: { _id: '$transport.routeId', n: { $sum: 1 } } }])
    ]);
    const n = new Map(counts.map(c => [String(c._id), c.n]));
    ok(res, { routes: routes.map(r => ({ ...r, passengers: n.get(String(r._id)) || 0 })) });
  }),
  create: wrap(async (req, res, next) => {
    const body = routeBody(req.body);
    if (!body.stops?.length) return next(new AppError('Add at least one stop', 400));
    ok(res, { route: await req.tenantDb.TransportRoute.create(body) }, 'Route added', 201);
  }),
  update: wrap(async (req, res, next) => {
    const { TransportRoute, Student } = req.tenantDb;
    const body = routeBody(req.body);
    if (body.stops) {
      const used = await Student.distinct('transport.stopName', { 'transport.routeId': req.params.id, status: 'active' });
      const missing = used.find(u => !body.stops.some(s => s.name === u));
      if (missing) return next(new AppError(`Students still use the stop "${missing}". Move them first.`, 400));
    }
    ok(res, { route: need(await TransportRoute.findByIdAndUpdate(req.params.id, body, { new: true, runValidators: true }), 'Route') }, 'Route updated');
  }),
  remove: wrap(async (req, res, next) => {
    const { TransportRoute, Student } = req.tenantDb;
    const n = await Student.countDocuments({ 'transport.routeId': req.params.id, status: 'active' });
    if (n) return next(new AppError(`${n} students still use this route`, 400));
    need(await TransportRoute.findByIdAndDelete(req.params.id), 'Route');
    ok(res, null, 'Route removed');
  }),
  passengers: wrap(async (req, res) => {
    const students = await req.tenantDb.Student.find({ 'transport.routeId': req.params.id, status: 'active' })
      .select('firstName lastName admissionNumber section transport guardians class').populate('class', 'name').sort({ 'transport.stopName': 1, firstName: 1 }).lean();
    ok(res, { students: students.map(s => ({
      _id: s._id, name: fullName(s), admissionNumber: s.admissionNumber, className: `${s.class?.name || ''} ${s.section || ''}`.trim(),
      stopName: s.transport.stopName, guardianName: s.guardians?.[0]?.name, guardianMobile: s.guardians?.[0]?.mobile
    })) });
  }),
  // Put a student on a route; can also add the monthly fee for the rest of the session
  assign: wrap(async (req, res, next) => {
    const { TransportRoute, Student, FeePayment } = req.tenantDb;
    const { studentId, stopName, addFees } = req.body;
    const route = need(await TransportRoute.findOne({ _id: req.params.id, isActive: true }).lean(), 'Route');
    const stop = need(route.stops.find(s => s.name === stopName), 'Stop');
    const student = need(await Student.findOne({ _id: studentId, status: 'active' }).populate('class', 'name'), 'Student');
    const others = await Student.countDocuments({ 'transport.routeId': route._id, status: 'active', _id: { $ne: student._id } });
    if (others >= route.capacity) return next(new AppError(`${route.name} is full (${route.capacity} seats)`, 400));

    student.transport = { routeId: route._id, stopName: stop.name };
    await student.save();

    let created = 0;
    if (addFees && stop.monthlyFee > 0) {
      const rows = buildInstalments({
        item: { label: 'Transport Fee', amount: stop.monthlyFee, frequency: 'monthly' }, academicYear: student.academicYear,
        startMonth: req.school.academicStartMonth, dueDay: req.school.feeSettings?.dueDay, joinedOn: todayKey()
      });
      const have = new Set(await FeePayment.distinct('period', { studentId: student._id, feeType: 'transport_fee', academicYear: student.academicYear }));
      for (const r of rows.filter(x => !have.has(x.period))) {
        await FeePayment.create({
          ...studentFields(student), academicYear: student.academicYear, feeType: 'transport_fee', feeLabel: r.label,
          period: r.period, totalAmount: r.amount, dueDate: r.dueDate, createdBy: req.user._id
        });
        created++;
      }
    }
    ok(res, { feeRecords: created }, `${fullName(student)} added to ${route.name}${created ? ` with ${created} monthly fee(s)` : ''}`);
  }),
  // Leaving the bus also removes unpaid transport fees for months that have not started
  unassign: wrap(async (req, res) => {
    const { Student, FeePayment } = req.tenantDb;
    const student = need(await Student.findOneAndUpdate({ _id: req.params.studentId }, { $unset: { transport: 1 } }), 'Student');
    const t = todayKey();
    const nextMonth = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1));
    const { deletedCount } = await FeePayment.deleteMany({ studentId: student._id, feeType: 'transport_fee', dueDate: { $gte: nextMonth }, period: { $gt: '' }, feeStructureId: null, paymentHistory: { $size: 0 } });
    ok(res, { removedFees: deletedCount }, `Removed from transport${deletedCount ? `, and ${deletedCount} future fee(s) cancelled` : ''}`);
  })
};

module.exports = { enquiries, publicForm, calendar, library, transport };
