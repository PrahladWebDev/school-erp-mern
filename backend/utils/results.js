'use strict';

const { round2 } = require('./helpers');

const gradeFor = (gradingSystem, percentage) => {
  const entry = [...(gradingSystem || [])]
    .sort((a, b) => b.minPercentage - a.minPercentage)
    .find(g => percentage >= g.minPercentage);
  return entry?.grade || 'F';
};

const isPending = (m) => !m.isAbsent && (m.marksObtained === null || m.marksObtained === undefined);

/**
 * Totals, percentage, grade and pass/fail for one student.
 * Any subject without marks → pending. Absent in every subject → absent.
 * Absent in some, or below pass marks in any → fail.
 */
const computeResult = (marks, gradingSystem) => {
  const totalMarks = round2(marks.reduce((s, m) => s + (m.isAbsent ? 0 : (m.marksObtained || 0)), 0));
  const totalMaxMarks = marks.reduce((s, m) => s + (m.maxMarks || 0), 0);
  const obtainedPercentage = totalMaxMarks > 0 ? round2((totalMarks / totalMaxMarks) * 100) : 0;

  let result = 'pass';
  if (!marks.length || marks.some(isPending)) result = 'pending';
  else if (marks.every(m => m.isAbsent)) result = 'absent';
  else if (marks.some(m => m.isAbsent || m.marksObtained < m.passMarks)) result = 'fail';

  return {
    totalMarks, totalMaxMarks, obtainedPercentage, result,
    grade: result === 'pending' || result === 'absent' ? undefined
      : result === 'fail' ? 'F' : gradeFor(gradingSystem, obtainedPercentage)
  };
};

module.exports = { gradeFor, computeResult };
