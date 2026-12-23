import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { examAPI } from '../../api';
import { Card, PageLoader, EmptyState, ProgressBar, StatCard } from '../../components/common';
import { Field } from '../../components/common/forms';
import { downloadCsv, downloadPdf, errMsg } from '../../utils/helpers';

const BADGE = { pass: 'success', fail: 'danger', absent: 'gray', pending: 'warning' };

// Results and class analysis, shared by admin and teachers
export default function ResultsPage() {
  const { school, user } = useSelector(s => s.auth);
  const isAdmin = user?.role === 'school_admin';
  const year = school?.currentAcademicYear;
  const [exams, setExams] = useState([]);
  const [examId, setExamId] = useState('');
  const [section, setSection] = useState('');
  const [results, setResults] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadExams = useCallback(() => (year
    ? examAPI.getAll({ academicYear: year }).then(r => setExams(r.data.data.exams || [])).catch(() => toast.error('Failed to load exams')).finally(() => setLoading(false))
    : undefined), [year]);
  useEffect(() => { loadExams(); }, [loadExams]);

  useEffect(() => {
    setResults([]); setAnalysis(null); setSection('');
    if (!examId) return undefined;
    let current = true;
    setBusy(true);
    Promise.all([examAPI.getResults({ examId }), examAPI.getAnalysis(examId).catch(() => null)])
      .then(([r, a]) => { if (current) { setResults(r.data.data.results || []); setAnalysis(a?.data.data || null); } })
      .catch(() => toast.error('Failed to load results'))
      .finally(() => current && setBusy(false));
    return () => { current = false; };
  }, [examId]);

  if (loading) return <PageLoader />;
  const exam = exams.find(e => e._id === examId);
  const sections = [...new Set(results.map(r => r.section).filter(Boolean))].sort();
  const rows = results.filter(r => !section || r.section === section);

  const publish = async () => {
    try { await examAPI.publish(examId, !exam.isResultPublished); toast.success(exam.isResultPublished ? 'Results hidden' : 'Results published'); loadExams(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  const exportCsv = () => {
    const subjects = exam.subjects.map(s => s.subjectName);
    downloadCsv(`${exam.name}-${exam.className}.csv`, [
      ['Rank', 'Roll No', 'Admission No', 'Name', 'Section', ...subjects, 'Total', 'Out of', '%', 'Grade', 'Result'],
      ...rows.map(r => [r.rank, r.rollNumber, r.admissionNumber, r.studentName, r.section,
        ...subjects.map(s => { const m = r.marks.find(x => x.subjectName === s); return m?.isAbsent ? 'AB' : m?.marksObtained; }),
        r.totalMarks, r.totalMaxMarks, r.obtainedPercentage, r.grade, r.result])
    ]);
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Exam Results</h1><p>Session {year}</p></div>
        {exam && results.length > 0 && <div className="row-actions">
          <button className="btn btn-outline" onClick={exportCsv}><Icon e="⬇" size={16} /> CSV</button>
          {isAdmin && <button className={`edit-only btn ${exam.isResultPublished ? 'btn-ghost' : 'btn-primary'}`} onClick={publish}>{exam.isResultPublished ? 'Unpublish' : 'Publish Results'}</button>}
        </div>}
      </div>
      <Card><div className="form-grid">
        <Field label="Exam" value={examId} onChange={setExamId} options={[{ value: '', label: 'Select exam' }, ...exams.map(e => ({ value: e._id, label: `${e.name} · ${e.className || ''}${e.isResultPublished ? ' (published)' : ''}` }))]} />
        {sections.length > 1 && <Field label="Section" value={section} onChange={setSection} options={[{ value: '', label: 'All sections' }, ...sections]} />}
      </div></Card>

      {busy ? <PageLoader /> : !examId ? <EmptyState icon="🏆" title="Select an exam" /> : !results.length
        ? <EmptyState icon="📝" title="No marks entered yet" description="Open Exams and enter marks first." /> : <>
          {analysis && <div className="grid-4 mt-4 mb-4">
            <StatCard icon="✅" label={`Passed of ${analysis.total}`} value={analysis.passed} color="var(--success)" bg="var(--success-bg)" />
            <StatCard icon="📊" label="Class average" value={`${analysis.avgPercentage}%`} />
            <StatCard icon="🏆" label="Highest" value={`${analysis.highest}%`} color="var(--warning)" bg="var(--warning-bg)" />
            <StatCard icon="⏳" label="Marks pending" value={analysis.pending} color="var(--danger)" bg="var(--danger-bg)" />
          </div>}
          <Card title={`${rows.length} students`}>
            <div className="table-wrapper"><table>
              <thead><tr><th>Rank</th><th>Student</th><th>Marks</th><th>%</th><th>Grade</th><th>Result</th><th /></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r._id}>
                  <td>{r.rank || '—'}</td>
                  <td><strong>{r.studentName}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>Roll {r.rollNumber || '—'}{r.section && ` · ${r.section}`}</div></td>
                  <td>{r.totalMarks}/{r.totalMaxMarks}</td>
                  <td style={{ minWidth: 120 }}><ProgressBar value={r.obtainedPercentage || 0} /></td>
                  <td><strong>{r.grade || '—'}</strong></td>
                  <td><span className={`badge badge-${BADGE[r.result]}`}>{r.result}</span></td>
                  <td>{r.result !== 'pending' && <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(examAPI.getReportCard(examId, r.studentId), `report-card-${r.admissionNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Report Card</button>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </Card>
          {analysis?.subjectAnalysis.length > 0 && (
            <Card title="Subject-wise" className="mt-4"><div className="table-wrapper"><table>
              <thead><tr><th>Subject</th><th>Average</th><th>Highest</th><th>Passed</th><th>Failed</th><th>Pass %</th></tr></thead>
              <tbody>{analysis.subjectAnalysis.map(s => (
                <tr key={s.subjectName}><td><strong>{s.subjectName}</strong></td><td>{s.avgMarks} / {s.maxMarks}</td><td>{s.highest}</td><td>{s.passCount}</td><td>{s.failCount}</td><td>{s.passPercentage}%</td></tr>
              ))}</tbody>
            </table></div></Card>
          )}
        </>}
    </div>
  );
}
