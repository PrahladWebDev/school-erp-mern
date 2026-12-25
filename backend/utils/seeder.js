'use strict';

/**
 * Demo data for the whole ERP.
 *   node utils/seeder.js            seed, only if this version was not seeded before
 *   node utils/seeder.js --force    seed again now
 *
 * It REPLACES the demo schools and their users. Real schools, their users and
 * your own super admin are never touched:
 *   1. everything is backed up to files (see backup.js)
 *   2. the new schools are built in new databases
 *   3. only when all of that worked, the old demo data is removed
 * Last year's records (seedLastYear.js) are only ever added, also to demo
 * schools that are already in use.
 * The deploy workflow runs it on every push. To make a normal push replace the
 * demo data again, raise SEED_VERSION. SEED_DEMO=false in .env turns demo data
 * and the login list off.
 */
require('dotenv').config();
// The logger hides crashes from the console; a failed deploy must show why
process.on('uncaughtException', err => { console.error('❌', err); process.exit(1); });
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectGlobalDB, getTenantConnection, closeAllConnections, buildTenantDbUri } = require('../config/database');
const User = require('../models/global/User');
const School = require('../models/global/School');
const AuditLog = require('../models/global/AuditLog');
const { Plan, SubscriptionInvoice } = require('../models/global/Billing');
const { nextSeq, yy } = require('./counter');
const { demoSchoolIds } = require('./demoScope');
const PaymentConfig = require('../models/global/PaymentConfig');
const { todayKey, addDays, sessionRange } = require('./dates');
const { backupAll } = require('./backup');
const { seedSchool } = require('./seedSchool');
const { addLastYear } = require('./seedLastYear');
const { addImages } = require('./seedImages');
const { PASSWORDS, SCHOOLS } = require('./demoData');

const SEED_VERSION = 1;

const currentSession = () => {
  const d = todayKey();
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${y}-${y + 1}`;
};
const monthsFrom = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1) - 86400000); // last day of a month

const run = async () => {
  const force = process.argv.includes('--force');
  if (process.env.SEED_DEMO === 'false') return console.log('SEED_DEMO=false: demo data is turned off');
  await connectGlobalDB();
  const marks = mongoose.connection.db.collection('demoseeds');
  const last = await marks.findOne({ _id: 'demo' });
  if (!force && last?.version >= SEED_VERSION) return console.log(`Demo data version ${last.version} is already in place. Nothing changed.`);

  // 1. Backup
  const demoIds = await demoSchoolIds(); // the only schools this script may remove
  const oldSchools = await School.find({ _id: { $in: demoIds } }).select('+dbUri').lean();
  const folder = await backupAll();
  console.log(`✅ Backup of all schools saved in ${folder}. ${oldSchools.length} demo school(s) will be replaced.`);

  // 2. Build the new schools; nothing old is touched until all are ready
  const plans = await Plan.all();
  const year = currentSession();
  const tag = Date.now().toString(36);
  const hashes = Object.fromEntries(await Promise.all(Object.entries(PASSWORDS).map(async ([role, p]) => [role, await bcrypt.hash(p, 10)])));
  const schools = [], users = [], invoices = [], logs = [], created = [];
  try {
    for (const [index, def] of SCHOOLS.entries()) {
      const plan = plans.find(p => p._id === def.plan);
      const start = sessionRange(year, 4).start;
      const dbName = `school_${def.code.toLowerCase()}_${tag}`;
      const school = new School({
        schoolCode: def.code, slug: def.code.toLowerCase(), name: def.name, shortName: def.shortName, type: def.type, board: def.board, medium: def.medium, email: `office@${def.code.toLowerCase()}.school`, phone: def.phone,
        address: def.address, location: def.location, primaryColor: def.color, principalName: def.principal, affiliationNumber: `DEMO/${1000 + index}`, udiseCode: `0900000000${index + 1}`,
        dbUri: buildTenantDbUri(dbName), dbName, adminEmail: `admin@${def.code.toLowerCase()}.school`, currentAcademicYear: year, academicStartMonth: 4, lateAfter: '08:15', onlineAdmissionsOpen: true,
        feeSettings: { dueDay: 10, lateFeeType: 'flat', lateFeeAmount: 50, graceDays: 5 }, status: 'active', isVerified: true, setupCompleted: true,
        subscription: { planName: def.plan, maxStudents: plan.maxStudents, maxTeachers: plan.maxTeachers, price: plan.yearlyPrice, billingCycle: 'yearly', startDate: start, ...(def.monthsLeft && { endDate: monthsFrom(todayKey(), def.monthsLeft + 1) }) }
      });
      await school.validate();
      const conn = await getTenantConnection(school._id, school.dbUri);
      created.push(conn);
      const out = await seedSchool({ conn, school: school.toObject(), def, index });
      school.stats = { ...out.stats, lastUpdated: new Date() };
      school.adminUserId = out.users[0]._id;
      schools.push(school);
      out.users.forEach((u, i) => users.push({ isActive: true, isDemo: true, isEmailVerified: true, mustChangePassword: false, ...u, password: hashes[u.role], schoolId: school._id, schoolCode: def.code, createdAt: new Date(Date.now() - 60000 + i), updatedAt: new Date() }));
      if (def.monthsLeft) invoices.push({ schoolId: school._id, schoolName: def.name, plan: def.plan, planName: plan.name, cycle: 'yearly', amount: plan.yearlyPrice, periodStart: start, periodEnd: school.subscription.endDate, paymentMode: 'upi', reference: 'DEMO' });
      const staff = out.users.filter(u => !['student', 'parent'].includes(u.role));
      [['CREATE', 'fees', 'POST', '/api/fees/collect'], ['UPDATE', 'exam', 'PUT', '/api/exams'], ['CREATE', 'notice', 'POST', '/api/notice-board'], ['UPDATE', 'attendance', 'POST', '/api/attendance'], ['CREATE', 'homework', 'POST', '/api/homework']]
        .forEach(([action, module, method, endpoint], i) => logs.push({ userId: staff[i]._id, userName: staff[i].name, userRole: staff[i].role, userEmail: staff[i].email, schoolId: school._id, schoolCode: def.code, action, module, method, endpoint, statusCode: 200, success: true, timestamp: new Date(Date.now() - (i + 1) * 5400000) }));
      console.log(`✅ ${def.name}: ${JSON.stringify(out.counts)}`);
    }
    // Demo super admin: can look at everything, cannot change anything
    users.push({ name: 'Demo Super Admin', email: 'superadmin@demo2024.school', role: 'super_admin', password: hashes.super_admin, isActive: true, isDemo: true, isEmailVerified: true, createdAt: new Date(), updatedAt: new Date() });
    const emails = users.map(u => u.email);
    if (new Set(emails).size !== emails.length) throw new Error(`Two demo logins have the same email: ${emails.find((e, i) => emails.indexOf(e) !== i)}`);
    // Real data in the way of a demo login or code: stop before anything is removed
    const taken = await User.findOne({ isDemo: { $ne: true }, schoolId: { $nin: demoIds }, email: { $in: emails } });
    if (taken) throw new Error(`${taken.email} is a real account, so it cannot be a demo login`);
    const real = await School.findOne({ _id: { $nin: demoIds }, $or: [{ schoolCode: { $in: schools.map(s => s.schoolCode) } }, { slug: { $in: schools.map(s => s.slug) } }] });
    if (real) throw new Error(`${real.name} is a real school that uses the code of a demo school`);
    // The same numbering as real payments, so two receipts never share a number
    for (const inv of invoices) inv.invoiceNumber = `SUB${yy()}${String(await nextSeq(mongoose.connection, `subscription-${yy()}`)).padStart(5, '0')}`;
  } catch (err) {
    for (const conn of created) await conn.dropDatabase().catch(() => {});
    throw err;
  }

  // 3. Swap. Only demo schools, everybody in them, and the demo super admin.
  const ofDemo = { schoolId: { $in: demoIds } };
  await Promise.all([
    User.deleteMany({ $or: [{ isDemo: true }, ofDemo] }), School.deleteMany({ _id: { $in: demoIds } }),
    SubscriptionInvoice.deleteMany(ofDemo), AuditLog.deleteMany(ofDemo), PaymentConfig.deleteMany(ofDemo)
  ]);
  await User.insertMany(users, { timestamps: false });
  await School.insertMany(schools);
  await SubscriptionInvoice.insertMany(invoices);
  await AuditLog.insertMany(logs);
  await marks.updateOne({ _id: 'demo' }, { $set: { version: SEED_VERSION, at: new Date(), backup: folder } }, { upsert: true });

  // First run on an empty server: your own super admin, from .env only
  if (!await User.exists({ role: 'super_admin', isDemo: { $ne: true } })) {
    if (process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD) {
      await User.create({ name: 'Super Administrator', email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD, role: 'super_admin', isEmailVerified: true });
      console.log('✅ Super admin created from .env');
    } else console.log('⚠️ No own super admin. Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in .env and run again with --force');
  }

  // Old databases last. Only ones this ERP made, and never one in use.
  const keep = new Set([mongoose.connection.db.databaseName, ...await School.distinct('dbName')]);
  for (const s of oldSchools) {
    const conn = await mongoose.createConnection(s.dbUri, { family: 4, serverSelectionTimeoutMS: 10000 }).asPromise();
    try {
      const name = conn.db.databaseName;
      if (name.startsWith('school_') && !keep.has(name)) { await conn.dropDatabase(); console.log(`🗑  Old database ${name} removed`); }
      else console.log(`⚠️ Database ${name} was left alone`);
    } finally { await conn.close(); }
  }
  console.log(`✅ ${users.length} demo logins are ready on the login page`);
};

run().then(addLastYear).then(addImages).then(() => closeAllConnections()).then(() => process.exit(0))
  .catch(err => { console.error('❌ Seeding failed:', err); process.exit(1); });
