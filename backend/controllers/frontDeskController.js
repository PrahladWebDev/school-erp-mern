'use strict';

// Helpdesk, visitors and early-pickup gate passes
const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const pdfService = require('../services/pdfService');
const { notify, resolveStudentRecipients } = require('../services/notificationService');
const { assertStudentAccess, isAdmin } = require('../utils/access');
const { nextSeq, yy } = require('../utils/counter');
const { searchRegex, pick, paginate, pageInfo, fullName } = require('../utils/helpers');
const { istMomentRange } = require('../utils/dates');

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (err) { next(err); } };
const ok = (res, data, message, code = 200) => res.status(code).json({ success: true, ...(message && { message }), data });
const need = (doc, what) => { if (!doc) throw new AppError(`${what} not found`, 404); return doc; };
const number = async (Model, key, prefix) => `${prefix}${yy()}${String(await nextSeq(Model.db, `${key}-${yy()}`)).padStart(4, '0')}`;
const isFamily = (user) => ['parent', 'student'].includes(user.role);
const from = (req) => ({ createdBy: req.user._id, createdByName: req.user.name, schoolId: req.schoolId });

// ══════════════════════════════════════════════════════════════════════════════
// HELPDESK
// ══════════════════════════════════════════════════════════════════════════════
const loadTicket = async (req) => {
  const ticket = need(mongoose.isValidObjectId(req.params.id) && await req.tenantDb.Ticket.findById(req.params.id), 'Request');
  if (isFamily(req.user) && String(ticket.raisedBy) !== String(req.user._id)) throw new AppError('Request not found', 404);
  return ticket;
};
const ticketFor = (req, t) => {
  const o = t.toObject ? t.toObject() : t;
  return isFamily(req.user) ? { ...o, messages: o.messages.filter(m => !m.internal) } : o;
};

const tickets = {
  list: wrap(async (req, res) => {
    const { Ticket } = req.tenantDb;
    const { page, limit, skip } = paginate(req.query);
    const base = isFamily(req.user) ? { raisedBy: req.user._id } : {};
    const filter = { ...base };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.search?.trim()) {
      const rx = searchRegex(req.query.search);
      filter.$or = [{ subject: rx }, { ticketNumber: rx }, { raisedByName: rx }, { studentName: rx }];
    }
    const [items, total, counts] = await Promise.all([
      Ticket.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
      Ticket.countDocuments(filter),
      Ticket.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);
    ok(res, { tickets: items.map(t => ticketFor(req, t)), counts: Object.fromEntries(counts.map(c => [c._id, c.n])), pagination: pageInfo(total, page, limit) });
  }),

  create: wrap(async (req, res) => {
    const { Ticket, Student } = req.tenantDb;
    const studentId = req.user.role === 'student' ? req.user.profileId : req.body.studentId;
    let student = null;
    if (studentId) {
      if (isFamily(req.user)) await assertStudentAccess(req, studentId);
      student = await Student.findById(studentId).populate('class', 'name').lean();
    }
    const ticket = await Ticket.create({
      ...pick(req.body, ['category', 'priority', 'subject', 'description']),
      ticketNumber: await number(Ticket, 'ticket', 'HD'),
      ...(student && { studentId, studentName: fullName(student), className: `${student.class?.name || ''} ${student.section || ''}`.trim() }),
      raisedBy: req.user._id, raisedByName: req.user.name, raisedByRole: req.user.role
    });
    await notify(req.tenantDb, {
      title: `New Request ${ticket.ticketNumber}`, message: `${ticket.raisedByName}: ${ticket.subject}`, type: 'helpdesk',
      priority: ticket.priority === 'urgent' ? 'high' : 'normal', recipientRoles: ['school_admin', 'receptionist'], relatedId: ticket._id, ...from(req)
    });
    ok(res, { ticket: ticketFor(req, ticket) }, `Request ${ticket.ticketNumber} sent`, 201);
  }),

  get: wrap(async (req, res) => ok(res, { ticket: ticketFor(req, await loadTicket(req)) })),

  reply: wrap(async (req, res) => {
    const ticket = await loadTicket(req);
    if (ticket.status === 'closed') throw new AppError('This request is closed', 400);
    const internal = !isFamily(req.user) && !!req.body.internal;
    ticket.messages.push({ text: req.body.text, byId: req.user._id, byName: req.user.name, byRole: req.user.role, internal });
    // A family reply reopens a resolved request; the first staff reply starts work on it
    if (isFamily(req.user) && ticket.status === 'resolved') { ticket.status = 'open'; ticket.resolvedAt = undefined; }
    else if (!isFamily(req.user) && !internal && ticket.status === 'open') ticket.status = 'in_progress';
    await ticket.save();
    if (!internal) {
      await notify(req.tenantDb, {
        title: `Reply on ${ticket.ticketNumber}`, message: `${req.user.name}: ${String(req.body.text).slice(0, 140)}`, type: 'helpdesk', relatedId: ticket._id,
        ...(isFamily(req.user) ? { recipientRoles: ['school_admin', 'receptionist'] } : { recipientIds: [ticket.raisedBy] }), ...from(req)
      });
    }
    ok(res, { ticket: ticketFor(req, ticket) }, 'Reply sent');
  }),

  setStatus: wrap(async (req, res) => {
    const ticket = await loadTicket(req);
    const { status } = req.body;
    // The family can only close its own request; staff can set any step
    const allowed = isFamily(req.user) ? ['closed'] : ['open', 'in_progress', 'resolved', 'closed'];
    if (!allowed.includes(status)) throw new AppError('This status is not allowed', 400);
    ticket.status = status;
    ticket.resolvedAt = status === 'resolved' ? new Date() : ['open', 'in_progress'].includes(status) ? undefined : ticket.resolvedAt;
    ticket.closedAt = status === 'closed' ? new Date() : undefined;
    await ticket.save();
    if (!isFamily(req.user)) {
      await notify(req.tenantDb, {
        title: `${ticket.ticketNumber}: ${status.replace('_', ' ')}`,
        message: status === 'resolved' ? `"${ticket.subject}" is resolved. Reply if the problem is still there.` : `"${ticket.subject}" is now ${status.replace('_', ' ')}.`,
        type: 'helpdesk', recipientIds: [ticket.raisedBy], relatedId: ticket._id, ...from(req)
      });
    }
    ok(res, { ticket: ticketFor(req, ticket) }, 'Status changed');
  })
};

// ══════════════════════════════════════════════════════════════════════════════
// VISITORS
// ══════════════════════════════════════════════════════════════════════════════
const visitors = {
  list: wrap(async (req, res) => {
    const { Visitor } = req.tenantDb;
    const { page, limit, skip } = paginate(req.query);
    const filter = {};
    if (req.query.inside === 'true') filter.checkOut = null;
    else if (req.query.from || req.query.to) filter.checkIn = istMomentRange(req.query.from, req.query.to);
    if (req.query.search?.trim()) { const rx = searchRegex(req.query.search); filter.$or = [{ name: rx }, { mobile: rx }, { passNumber: rx }]; }
    const [items, total, inside] = await Promise.all([
      Visitor.find(filter).sort({ checkIn: -1 }).skip(skip).limit(limit).lean(), Visitor.countDocuments(filter), Visitor.countDocuments({ checkOut: null })
    ]);
    ok(res, { visitors: items, inside, pagination: pageInfo(total, page, limit) });
  }),
  create: wrap(async (req, res) => {
    const { Visitor } = req.tenantDb;
    const visitor = await Visitor.create({
      ...pick(req.body, ['name', 'mobile', 'purpose', 'toMeet', 'people', 'vehicleNumber', 'remarks']),
      passNumber: await number(Visitor, 'visitor', 'V'), createdBy: req.user._id, createdByName: req.user.name
    });
    ok(res, { visitor }, `${visitor.name} checked in`, 201);
  }),
  checkOut: wrap(async (req, res) => {
    const visitor = need(await req.tenantDb.Visitor.findOneAndUpdate({ _id: req.params.id, checkOut: null }, { checkOut: new Date() }, { new: true }), 'Visitor inside');
    ok(res, { visitor }, `${visitor.name} checked out`);
  })
};

// ══════════════════════════════════════════════════════════════════════════════
// GATE PASS — a child leaves early only after the parent's OTP
// ══════════════════════════════════════════════════════════════════════════════
const OTP_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const hash = (id, otp) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${id}:${otp}`).digest('hex');

const sendOtp = async (req, pass) => {
  // Only parents get it, never the student
  const recipientIds = await resolveStudentRecipients(req.tenantDb, [pass.studentId], { students: false, guardians: true });
  if (!recipientIds.length) return false;
  const otp = String(crypto.randomInt(100000, 1000000));
  await req.tenantDb.GatePass.updateOne({ _id: pass._id }, {
    otpHash: hash(pass._id, otp), otpExpires: new Date(Date.now() + OTP_MINUTES * 60000), otpAttempts: 0
  });
  const sent = await notify(req.tenantDb, {
    title: `Early Pickup OTP: ${otp}`, priority: 'high', type: 'gatepass',
    message: `${pass.pickupName}${pass.pickupRelation ? ` (${pass.pickupRelation})` : ''} is at school to pick up ${pass.studentName}. Reason: ${pass.reason}. Share the OTP ${otp} only if you agree. It works for ${OTP_MINUTES} minutes.`,
    recipientIds, relatedId: pass._id, ...from(req)
  });
  return !!sent;
};

const markLeft = async (req, pass, verifiedBy, overrideReason) => {
  const done = need(await req.tenantDb.GatePass.findOneAndUpdate({ _id: pass._id, status: 'waiting' },
    { $set: { status: 'left', verifiedBy, overrideReason, leftAt: new Date() }, $unset: { otpHash: 1 } }, { new: true }), 'Waiting gate pass');
  await notify(req.tenantDb, {
    title: 'Child Left School', message: `${done.studentName} left school with ${done.pickupName}.`, type: 'gatepass',
    recipientIds: await resolveStudentRecipients(req.tenantDb, [done.studentId], { students: false, guardians: true }), relatedId: done._id, ...from(req)
  });
  return done;
};

const gatePasses = {
  list: wrap(async (req, res) => {
    const { GatePass } = req.tenantDb;
    const { page, limit, skip } = paginate(req.query);
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.from || req.query.to) filter.createdAt = istMomentRange(req.query.from, req.query.to);
    if (req.query.search?.trim()) { const rx = searchRegex(req.query.search); filter.$or = [{ studentName: rx }, { admissionNumber: rx }, { passNumber: rx }, { pickupName: rx }]; }
    const [items, total] = await Promise.all([GatePass.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), GatePass.countDocuments(filter)]);
    ok(res, { passes: items, pagination: pageInfo(total, page, limit) });
  }),
  create: wrap(async (req, res) => {
    const { GatePass, Student } = req.tenantDb;
    const student = need(mongoose.isValidObjectId(req.body.studentId) && await Student.findOne({ _id: req.body.studentId, status: 'active' }).populate('class', 'name').lean(), 'Student');
    if (await GatePass.exists({ studentId: student._id, status: 'waiting' })) throw new AppError(`${fullName(student)} already has a gate pass waiting`, 409);
    const body = pick(req.body, ['reason', 'pickupName', 'pickupRelation', 'pickupMobile']);
    if (!body.pickupMobile) delete body.pickupMobile;
    const pass = await GatePass.create({
      ...body, studentId: student._id, studentName: fullName(student), admissionNumber: student.admissionNumber,
      className: `${student.class?.name || ''} ${student.section || ''}`.trim(),
      passNumber: await number(GatePass, 'gatepass', 'GP'), createdBy: req.user._id, createdByName: req.user.name
    });
    const sent = await sendOtp(req, pass);
    ok(res, { pass, otpSent: sent }, sent ? 'OTP sent to the parent in the app' : 'No parent login is linked, so no OTP was sent. The admin must approve this pass.', 201);
  }),
  resend: wrap(async (req, res) => {
    const pass = need(await req.tenantDb.GatePass.findOne({ _id: req.params.id, status: 'waiting' }), 'Waiting gate pass');
    if (pass.otpExpires && pass.otpExpires - Date.now() > (OTP_MINUTES - 1) * 60000) throw new AppError('Please wait a minute before sending another OTP', 429);
    if (!await sendOtp(req, pass)) throw new AppError('No parent login is linked to this student', 400);
    ok(res, null, 'New OTP sent');
  }),
  verify: wrap(async (req, res) => {
    const { GatePass } = req.tenantDb;
    // Count the try first, so parallel guesses cannot get past the limit
    const pass = await GatePass.findOneAndUpdate(
      { _id: req.params.id, status: 'waiting', otpAttempts: { $lt: MAX_ATTEMPTS } }, { $inc: { otpAttempts: 1 } }, { new: true }
    ).select('+otpHash');
    if (!pass) throw new AppError('Too many wrong tries, or the pass is not waiting. Send a new OTP.', 400);
    if (!pass.otpHash || pass.otpExpires < new Date()) throw new AppError('The OTP has expired. Send a new one.', 400);
    const a = Buffer.from(hash(pass._id, String(req.body.otp || '').trim()));
    const b = Buffer.from(pass.otpHash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new AppError(`Wrong OTP. ${MAX_ATTEMPTS - pass.otpAttempts} tries left.`, 400);
    ok(res, { pass: await markLeft(req, pass, 'otp') }, 'OTP correct. The student can leave.');
  }),
  // For a parent who cannot open the app: admin only, with a reason on record
  approve: wrap(async (req, res) => {
    if (!isAdmin(req.user)) throw new AppError('Only the admin can approve without an OTP', 403);
    if (!req.body.reason?.trim()) throw new AppError('Write how the parent confirmed, e.g. phone call', 400);
    const pass = need(await req.tenantDb.GatePass.findOne({ _id: req.params.id, status: 'waiting' }), 'Waiting gate pass');
    ok(res, { pass: await markLeft(req, pass, 'admin', req.body.reason.trim()) }, 'Approved. The student can leave.');
  }),
  cancel: wrap(async (req, res) => {
    const pass = need(await req.tenantDb.GatePass.findOneAndUpdate({ _id: req.params.id, status: 'waiting' }, { $set: { status: 'cancelled' }, $unset: { otpHash: 1 } }, { new: true }), 'Waiting gate pass');
    ok(res, { pass }, 'Gate pass cancelled');
  }),
  pdf: wrap(async (req, res) => {
    const pass = need(await req.tenantDb.GatePass.findOne({ _id: req.params.id, status: 'left' }).lean(), 'Approved gate pass');
    const pdf = await pdfService.generateGatePass({ school: req.school, pass });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${pass.passNumber}.pdf"` });
    res.send(pdf);
  })
};

module.exports = { tickets, visitors, gatePasses };
