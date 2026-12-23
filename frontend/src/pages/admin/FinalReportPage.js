import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { classAPI, finalReportAPI } from '../../api';
import { Card, PageLoader, EmptyState, Tabs } from '../../components/common';
import { Field } from '../../components/common/forms';
import { titleCase, errMsg, downloadPdf } from '../../utils/helpers';

const GRADES = ['', 'A', 'B', 'C', 'D', 'E'];
const COLOR = { pass: 'success', fail: 'danger', pending: 'gray' };

export default function FinalReportPage() {
  const { user, school } = useSelector(s => s.auth);
  const isAdmin = user?.role === 'school_admin';
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [sheet, setSheet] = useState(null);
  const [tab, setTab] = useState('result');
  const [weights, setWeights] = useState({});
  const [areas, setAreas] = useState('');
  const [co, setCo] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (school?.currentAcademicYear) classAPI.getAll({ academicYear: school.currentAcademicYear }).then(r => setClasses(r.data.data.classes || [])).catch(() => toast.error('Failed to load classes'));
  }, [school?.currentAcademicYear]);

  const load = useCallback(async () => {
    if (!classId) return;
    try {
      const d = (await finalReportAPI.get(classId)).data.data;
      setSheet(d);
      setWeights(Object.fromEntries(d.config.components.map(c => [c.examId, c.weight])));
      setAreas(d.config.areas.join('\n'));
      setCo(Object.fromEntries(d.rows.map(r => [r.studentId, { remarks: r.remarks, ...Object.fromEntries(r.coScholastic.map(g => [`g:${g.area}`, g.grade])) }])));
      if (!d.config.components.length && isAdmin) setTab('setup');
    } catch (err) { toast.error(errMsg(err)); }
  }, [classId, isAdmin]);
  useEffect(() => { setSheet(null); setTab('result'); load(); }, [load]);

  const run = async (fn) => { setBusy(true); try { const r = await fn(); if (r?.data?.message) toast.success(r.data.message); await load(); return true; } catch (err) { toast.error(errMsg(err)); return false; } finally { setBusy(false); } };
  const total = Object.values(weights).reduce((s, w) => s + (Number(w) || 0), 0);
  const saveSetup = async () => {
    if (total !== 100) return toast.error('The weights must add up to 100');
    if (await run(() => finalReportAPI.saveConfig({ classId, components: Object.entries(weights).map(([examId, weight]) => ({ examId, weight })), areas: areas.split('\n') }))) setTab('result');
  };
  const saveCo = () => run(() => finalReportAPI.saveCoScholastic({
    classId, rows: sheet.rows.map(r => ({ studentId: r.studentId, remarks: co[r.studentId]?.remarks || '', grades: sheet.config.areas.map(area => ({ area, grade: co[r.studentId]?.[`g:${area}`] || '' })) }))
  }));
  const print = (studentIds) => run(() => downloadPdf(finalReportAPI.getCards(classId, studentIds), 'final-report-cards.pdf'));
  const setCell = (id, k, v) => setCo(c => ({ ...c, [id]: { ...c[id], [k]: v } }));
  const published = sheet?.config.isPublished;
  const ready = sheet?.rows.filter(r => r.result !== 'pending').length;
  const tabs = [{ key: 'result', label: '🏆 Result' }, { key: 'co', label: '🎨 Co-scholastic Grades' }, ...(isAdmin ? [{ key: 'setup', label: '⚖️ Exam Weights' }] : [])];

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Final Report Card</h1><p>All exams of the session combined into one result</p></div>
        {sheet && ready > 0 && <div className="row-actions">
          <button className="btn btn-outline" disabled={busy} onClick={() => print()}><Icon e="🖨" size={16} /> Print All ({ready})</button>
          {isAdmin && <button className="edit-only btn btn-primary" disabled={busy} onClick={() => window.confirm(published ? 'Hide the report cards from families?' : 'Publish? Students and parents will be able to see the final report cards.') && run(() => finalReportAPI.publish(classId, !published))}>{published ? 'Unpublish' : 'Publish'}</button>}
        </div>}
      </div>
      <Card className="mb-4"><Field label="Class" value={classId} onChange={setClassId} options={[{ value: '', label: 'Select class' }, ...classes.map(c => ({ value: c._id, label: c.name }))]} /></Card>

      {!classId ? <EmptyState icon="🎓" title="Select a class" /> : !sheet ? <PageLoader /> : <>
        {published && <div className="note note-info">Published. Families can see and download these report cards.</div>}
        <Tabs tabs={tabs} activeTab={tab} onTab={setTab} />

        {tab === 'setup' && <fieldset className="plain" disabled={!!school?.oldSession}><Card title="Exam Weights" action={<strong style={{ color: total === 100 ? 'var(--success)' : 'var(--danger)' }}>{total} / 100</strong>}>
          {!sheet.exams.length ? <p>No exams for this class yet. Create them on the Exams page.</p> : <>
            <p style={{ color: 'var(--gray-500)', fontSize: '0.97rem' }}>Example: unit tests 20, half-yearly 30, annual 50. Leave an exam blank to skip it.</p>
            <div className="form-grid">{sheet.exams.map(e => <Field key={e._id} label={`${e.name} (${titleCase(e.examType)})`} type="number" min={0} max={100} value={weights[e._id] ?? ''} onChange={v => setWeights(w => { const n = { ...w, [e._id]: v }; if (!Number(v)) delete n[e._id]; return n; })} />)}
              <Field label="Co-scholastic areas, one per line" full type="textarea" value={areas} onChange={setAreas} /></div>
            <button className="edit-only btn btn-primary" disabled={busy} onClick={saveSetup}>Save</button></>}
        </Card></fieldset>}

        {tab === 'result' && (!sheet.config.components.length ? <EmptyState icon="⚖️" title="Exam weights are not set" description="The admin decides how much each exam counts." /> : <Card><div className="table-wrapper"><table>
          <thead><tr><th>Rank</th><th>Student</th>{sheet.rows[0]?.subjects.map(s => <th key={s.subjectName}>{s.subjectName}</th>)}<th>Overall</th><th>Grade</th><th>Result</th><th /></tr></thead>
          <tbody>{sheet.rows.map(r => <tr key={r.studentId}>
            <td>{r.rank || '—'}</td><td><strong>{r.name}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{r.admissionNumber} · {r.section}</div></td>
            {r.subjects.map(s => <td key={s.subjectName} style={{ color: s.passed || r.result === 'pending' ? undefined : 'var(--danger)' }}>{r.result === 'pending' ? '—' : s.total}</td>)}
            <td><strong>{r.result === 'pending' ? '—' : `${r.percentage}%`}</strong></td><td>{r.grade || '—'}</td><td><span className={`badge badge-${COLOR[r.result]}`}>{titleCase(r.result)}</span></td>
            <td>{r.result !== 'pending' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => print(r.studentId)}><Icon e="📄" size={16} /> PDF</button>}</td></tr>)}
          {!sheet.rows.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>No active students in this class.</td></tr>}</tbody></table></div>
          <p style={{ fontSize: '0.92rem', color: 'var(--gray-500)', marginTop: 10 }}>Pending means marks are missing in at least one exam. Enter them, or mark the student absent.</p></Card>)}

        {tab === 'co' && <Card title="Co-scholastic Grades" action={sheet.canGrade && <button className="edit-only btn btn-primary btn-sm" disabled={busy || !sheet.rows.length} onClick={saveCo}>{busy ? 'Saving...' : 'Save'}</button>}>
          {!sheet.canGrade && !school?.oldSession && <div className="note note-info">Only the class teacher or the admin can enter these grades.</div>}
          <div className="table-wrapper"><table>
            <thead><tr><th>Student</th>{sheet.config.areas.map(a => <th key={a}>{a}</th>)}<th>Remarks</th></tr></thead>
            <tbody>{sheet.rows.map(r => <tr key={r.studentId}><td><strong>{r.name}</strong></td>
              {sheet.config.areas.map(a => <td key={a}><select className="form-select" style={{ width: 72 }} aria-label={`${a}, ${r.name}`} disabled={!sheet.canGrade} value={co[r.studentId]?.[`g:${a}`] || ''} onChange={e => setCell(r.studentId, `g:${a}`, e.target.value)}>{GRADES.map(g => <option key={g} value={g}>{g || '—'}</option>)}</select></td>)}
              <td><input className="form-input" style={{ minWidth: 200 }} maxLength={300} aria-label={`Remarks, ${r.name}`} disabled={!sheet.canGrade} value={co[r.studentId]?.remarks || ''} onChange={e => setCell(r.studentId, 'remarks', e.target.value)} /></td></tr>)}</tbody></table></div>
        </Card>}
      </>}
    </div>
  );
}
