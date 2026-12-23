'use strict';

// Drawn portraits and logos for the demo schools (assets/demo, no real people).
// Fills only empty photos, and each school gets it once.
const School = require('../models/global/School');
const User = require('../models/global/User');
const { getTenantConnection } = require('../config/database');
const getTenantModels = require('../models/tenant/index');
const D = require('./demoData');

const WOMEN = new Set([...D.MOTHERS, ...D.GIRLS, 'Meera', 'Kavita', 'Ritu', 'Kamla', 'Shalini', 'Pinky', 'Nancy', 'Rubina']);
const COUNT = 12;
const url = (kind, n) => `/media/demo/${kind}-${n % COUNT + 1}.png`;
const adult = (name) => (WOMEN.has(name.replace(/^(Dr|Mr|Mrs|Ms) /, '').split(' ')[0]) || /^(Mrs|Ms) /.test(name) ? 'woman' : 'man');
const empty = (field) => ({ [`${field}.url`]: { $in: [null, ''] } });

const fill = async (school, index) => {
  const conn = await getTenantConnection(school._id, school.dbUri);
  const M = getTenantModels(conn);
  const note = conn.collection('lastyearseed');
  if (await note.findOne({ _id: 'images' })) return;

  await School.updateOne({ _id: school._id, ...empty('logo') }, { $set: { 'logo.url': `/media/demo/logo-${index + 1}.png` } });
  const users = [];
  const setUser = (id, picture) => id && users.push({ updateOne: { filter: { _id: id, ...empty('avatar') }, update: { $set: { 'avatar.url': picture } } } });

  const people = async (Model, sort, kindOf) => {
    const seen = {};
    const ops = (await Model.find().sort(sort).select('gender photo userId').lean()).map(p => {
      const kind = kindOf(p);
      const picture = p.photo?.url || url(kind, (seen[kind] = (seen[kind] ?? index * 5 - 1) + 1));
      setUser(p.userId, picture);
      return { updateOne: { filter: { _id: p._id, ...empty('photo') }, update: { $set: { 'photo.url': picture } } } };
    });
    if (ops.length) await Model.bulkWrite(ops, { timestamps: false });
  };
  await people(M.Student, { admissionNumber: 1 }, s => (s.gender === 'female' ? 'girl' : 'boy'));
  await people(M.Teacher, { employeeId: 1 }, t => (t.gender === 'female' ? 'woman' : 'man'));

  const others = await User.find({ schoolId: school._id, isDemo: true, role: { $nin: ['student', 'teacher'] } }).sort({ createdAt: 1 }).select('name').lean();
  others.forEach((u, i) => setUser(u._id, url(adult(u.name), i + 5)));
  if (users.length) await User.bulkWrite(users, { timestamps: false });
  await note.insertOne({ _id: 'images', at: new Date() });
  console.log(`✅ ${school.name}: logo and photos added`);
};

const addImages = async () => {
  if (process.env.SEED_DEMO === 'false') return;
  for (const [index, def] of D.SCHOOLS.entries()) {
    const school = await School.findOne({ schoolCode: def.code }).select('+dbUri').lean();
    if (school && await User.exists({ schoolId: school._id, role: 'school_admin', isDemo: true })) await fill(school, index);
  }
};

module.exports = { addImages };
