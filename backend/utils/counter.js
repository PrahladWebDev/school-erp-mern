'use strict';

const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String },
  seq: { type: Number, default: 0 }
}, { versionKey: false });

const getCounterModel = (conn) => conn.models.Counter || conn.model('Counter', counterSchema);

/**
 * Atomic running number per tenant DB. `initFn` gives the highest number
 * already in use the first time a key is needed, so old records never clash.
 */
const nextSeq = async (conn, key, initFn) => {
  const Counter = getCounterModel(conn);
  if (!(await Counter.exists({ _id: key }))) {
    const seq = initFn ? await initFn() : 0;
    await Counter.updateOne({ _id: key }, { $setOnInsert: { seq } }, { upsert: true })
      .catch(err => { if (err.code !== 11000) throw err; });
  }
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true });
  return doc.seq;
};

// Highest trailing number among values that start with `prefix`
const maxSuffix = (values, prefix) => values.reduce((max, v) => {
  if (typeof v !== 'string' || !v.startsWith(prefix)) return max;
  const n = parseInt(v.slice(prefix.length), 10);
  return n > max ? n : max;
}, 0);

const yy = () => new Date().getFullYear().toString().slice(-2);

module.exports = { getCounterModel, nextSeq, maxSuffix, yy };
