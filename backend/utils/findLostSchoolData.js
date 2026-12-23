'use strict';

/**
 * Older versions pointed a school at a NEW, EMPTY database whenever the super
 * admin changed its name, so its students and fees seemed to disappear. The data
 * is still in the old database. This script finds and reconnects it.
 *
 *   node utils/findLostSchoolData.js                          list only, changes nothing
 *   node utils/findLostSchoolData.js link SCHOOLCODE DBNAME   reconnect a school
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { connectGlobalDB, buildTenantDbUri } = require('../config/database');
const School = require('../models/global/School');

const run = async () => {
  const conn = (await connectGlobalDB()).connection;
  const [, , command, code, dbName] = process.argv;
  const count = (name) => conn.getClient().db(name).collection('students').countDocuments();

  if (command === 'link') {
    const school = await School.findOne({ schoolCode: String(code).toUpperCase() });
    if (!school) throw new Error(`No school with code ${code}`);
    if (!dbName || !(await count(dbName))) throw new Error(`Database ${dbName} has no students`);
    if (await School.exists({ dbName, _id: { $ne: school._id } })) throw new Error(`${dbName} belongs to another school`);
    console.log(`${school.name}: ${school.dbName} (${await count(school.dbName)} students) -> ${dbName} (${await count(dbName)} students)`);
    await School.updateOne({ _id: school._id }, { dbName, dbUri: buildTenantDbUri(dbName) });
    console.log('Linked. Restart the backend now: pm2 reload schoolerp-api');
    return;
  }

  const schools = await School.find().select('name schoolCode dbName').lean();
  const linked = new Set(schools.map(s => s.dbName));
  console.log('Schools:');
  for (const s of schools) console.log(`  ${s.schoolCode}  ${s.name}  ${s.dbName}  ${await count(s.dbName)} students`);
  const { databases } = await conn.db.admin().listDatabases({ nameOnly: true });
  const lost = databases.map(d => d.name).filter(n => n.startsWith('school_') && !linked.has(n) && n !== conn.db.databaseName);
  console.log(lost.length ? '\nDatabases not linked to any school:' : '\nNo unlinked school databases found.');
  for (const n of lost) console.log(`  ${n}  ${await count(n)} students`);
};

run().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
