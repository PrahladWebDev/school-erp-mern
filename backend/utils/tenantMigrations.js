'use strict';

/**
 * One-time data repairs for a school's database. Runs automatically the first
 * time a school's database is opened after an update, and records the version it
 * reached, so it never runs twice. Uses raw collections only, so it is safe to
 * run before the Mongoose models (and their indexes) are created.
 */
const { logger } = require('./logger');
const { computeResult } = require('./results');
const { dayKey } = require('./dates');

const VERSION = 1;

const v1 = async (conn, schoolId) => {
  const db = conn.db;
  const has = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));

  // Keep a copy of everything this step may change: before_v1_students, before_v1_results, ...
  for (const name of ['feepayments', 'students', 'results', 'attendances', 'teacherattendances']) {
    if (has.has(name)) await db.collection(name).aggregate([{ $match: {} }, { $out: `before_v1_${name}` }]).toArray();
  }

  // 1. This unique index allowed only ONE unpaid fee record per school
  if (has.has('feepayments')) {
    const indexes = await db.collection('feepayments').indexes();
    for (const ix of indexes) {
      if (ix.key['paymentHistory.receiptNumber'] && ix.unique) await db.collection('feepayments').dropIndex(ix.name);
    }
  }

  if (has.has('students')) {
    const students = db.collection('students');
    // 2. 'left' was never a valid status
    await students.updateMany({ status: 'left' }, { $set: { status: 'inactive' } });

    // 3. Parent logins were never linked to their children
    const User = require('../models/global/User');
    const parents = await User.find({ schoolId, role: 'parent' }).select('_id email mobile').lean();
    const byEmail = new Map(parents.filter(p => p.email).map(p => [p.email, p._id]));
    const byMobile = new Map(parents.filter(p => p.mobile).map(p => [p.mobile, p._id]));
    for await (const s of students.find({ 'guardians.0': { $exists: true } })) {
      let changed = false;
      const guardians = s.guardians.map(g => {
        if (g.userId) return g;
        const userId = byEmail.get(g.email) || byMobile.get(g.mobile);
        if (!userId) return g;
        changed = true;
        return { ...g, userId };
      });
      if (changed) await students.updateOne({ _id: s._id }, { $set: { guardians } });
    }
  }

  // 4. Totals / percentage / pass-fail were never calculated
  if (has.has('results')) {
    const exams = new Map((await db.collection('exams').find({}).toArray()).map(e => [String(e._id), e]));
    for await (const r of db.collection('results').find({})) {
      await db.collection('results').updateOne({ _id: r._id }, {
        $set: computeResult(r.marks || [], exams.get(String(r.examId))?.gradingSystem)
      }, { ignoreUndefined: true });
    }
  }

  // 5. Dates saved at local midnight on a server running in Indian time
  for (const name of ['attendances', 'teacherattendances']) {
    if (!has.has(name)) continue;
    for await (const a of db.collection(name).find({}, { projection: { date: 1 } })) {
      const fixed = dayKey(a.date);
      if (fixed && fixed.getTime() !== a.date.getTime()) {
        await db.collection(name).updateOne({ _id: a._id }, { $set: { date: fixed } })
          .catch(err => { if (err.code !== 11000) throw err; });
      }
    }
  }

  // 6. "All Sections" registers are split per section, so a day is never counted twice
  if (has.has('attendances') && has.has('students')) {
    const att = db.collection('attendances');
    for (const a of await att.find({ section: { $in: [null, ''] } }).toArray()) {
      const studentIds = a.records.map(r => r.studentId);
      const list = await db.collection('students').find({ _id: { $in: studentIds } }, { projection: { section: 1 } }).toArray();
      const sectionOf = new Map(list.map(s => [String(s._id), s.section || '']));
      const groups = {};
      a.records.forEach(r => { (groups[sectionOf.get(String(r.studentId)) || ''] ||= []).push(r); });
      const moved = Object.keys(groups).filter(Boolean);
      if (!moved.length) continue;
      for (const section of moved) {
        const { _id, records, ...rest } = a;
        const same = await att.findOne({ classId: a.classId, date: a.date, section });
        if (same) {
          const seen = new Set(same.records.map(r => String(r.studentId)));
          await att.updateOne({ _id: same._id }, { $push: { records: { $each: groups[section].filter(r => !seen.has(String(r.studentId))) } } });
        } else await att.insertOne({ ...rest, section, records: groups[section] });
      }
      if (groups['']) await att.updateOne({ _id: a._id }, { $set: { records: groups[''] } });
      else await att.deleteOne({ _id: a._id });
    }
  }
};

const runTenantMigrations = async (conn, schoolId) => {
  const meta = conn.db.collection('schemameta');
  const doc = await meta.findOne({ _id: 'migrations' });
  if ((doc?.version || 0) >= VERSION) return;
  await v1(conn, schoolId);
  await meta.updateOne({ _id: 'migrations' }, { $set: { version: VERSION, at: new Date() } }, { upsert: true });
  logger.info(`Tenant data updated to version ${VERSION} for school: ${schoolId}`);
};

module.exports = { runTenantMigrations };
