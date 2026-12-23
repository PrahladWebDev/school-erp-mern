import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { examAPI, classAPI } from '../../api';
import { PageLoader, EmptyState, Modal } from '../../components/common';
import { Field } from '../../components/common/forms';
import { fmtDate, dateInput, titleCase, errMsg } from '../../utils/helpers';

const TYPES = ['unit_test', 'half_yearly', 'annual', 'pre_board', 'practical', 'oral', 'other'].map(t => ({ value: t, label: titleCase(t) }));
const STATUS_COLOR = { upcoming: 'info', ongoing: 'warning', completed: 'success', cancelled: 'danger' };
const blankSubject = () => ({ subjectName: '', maxMarks: 100, passMarks: 35, examDate: '', startTime: '' });

export default function ExamsPage() {
  const navigate = useNavigate();
  const { school } = useSelector(s => s.auth);
  const year = school?.currentAcademicYear;
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    if (!year) return;
    examAPI.getAll({ academicYear: year }).then(r => setExams(r.data.data.exams || []))
      .catch(err => toast.error(errMsg(err, 'Failed to load exams'))).finally(() => setLoading(false));
  }, [year]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (year) classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || [])).catch(() => {}); }, [year]);

  // Choosing a class fills in the subjects set on the Classes page
  const pickClass = (classId) => setForm(f => {
    const subs = classes.find(c => c._id === classId)?.subjects || [];
    const untouched = f.subjects.every(s => !s.subjectName) || f.autoFilled;
    return { ...f, classId, ...(untouched && subs.length && { autoFilled: true, subjects: subs.map(s => ({ ...blankSubject(), subjectName: s.name, maxMarks: s.maxMarks || 100, passMarks: s.passMarks ?? 35 })) }) };
  });
  const setSubject = (i, k, v) => setForm(f => ({ ...f, autoFilled: false, subjects: f.subjects.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  const openEdit = (e) => setForm({
    _id: e._id, locked: e.resultsEntered > 0, name: e.name, examType: e.examType, classId: e.classId?._id || '', startDate: dateInput(e.startDate), endDate: dateInput(e.endDate),
    subjects: e.subjects.map(s => ({ subjectName: s.subjectName, maxMarks: s.maxMarks, passMarks: s.passMarks, examDate: dateInput(s.examDate), startTime: s.startTime || '' }))
  });

  const save = async () => {
    if (!form.name.trim() || !form.classId) return toast.error('Exam name and class are required');
    setSaving(true);
    const { _id, locked, autoFilled, ...body } = form;
    body.subjects = body.subjects.map(s => ({ ...s, maxMarks: Number(s.maxMarks), passMarks: Number(s.passMarks) }));
    try {
      if (_id) await examAPI.update(_id, body); else await examAPI.create({ ...body, academicYear: year });
      toast.success(_id ? 'Exam updated' : 'Exam created');
      setForm(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };

  const act = async (question, fn, done) => {
    if (question && !window.confirm(question)) return;
    try { await fn(); toast.success(done); load(); } catch (err) { toast.error(errMsg(err)); }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Examinations</h1><p>Session {year}</p></div>
        <button className="edit-only btn btn-primary" onClick={() => setForm({ name: '', examType: 'unit_test', classId: '', startDate: '', endDate: '', subjects: [blankSubject()] })}>+ Create Exam</button>
      </div>

      {loading ? <PageLoader /> : !exams.length ? <EmptyState icon="📋" title="No exams yet" description="Create an exam, then enter marks and publish the results." /> : (
        <div className="grid-3">{exams.map(e => (
          <div key={e._id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <h3 style={{ fontSize: '1rem' }}>{e.name}</h3>
              <span className={`badge badge-${STATUS_COLOR[e.status] || 'gray'}`}>{e.status}</span>
            </div>
            <div style={{ fontSize: '0.92rem', color: 'var(--gray-500)', marginBottom: 12, lineHeight: 1.8 }}>
              <div>{e.className} · {titleCase(e.examType)}</div>
              <div>{fmtDate(e.startDate)}{e.endDate ? ` to ${fmtDate(e.endDate)}` : ''}</div>
              <div>{e.subjects?.length || 0} subjects · marks saved for {e.resultsEntered} students</div>
            </div>
            <div className="row-actions">
              {e.status !== 'cancelled' && <button className="btn btn-outline btn-sm" onClick={() => navigate(`/admin/exams/${e._id}/marks`)}>{school?.oldSession ? 'See Marks' : 'Enter Marks'}</button>}
              {e.status !== 'cancelled' && e.resultsEntered > 0 && (e.isResultPublished
                ? <button className="edit-only btn btn-ghost btn-sm" onClick={() => act('Hide these results from students and parents?', () => examAPI.publish(e._id, false), 'Results hidden')}>Unpublish</button>
                : <button className="edit-only btn btn-accent btn-sm" onClick={() => act('Publish? Students and parents will be able to see the results.', () => examAPI.publish(e._id), 'Results published')}>Publish</button>)}
              {['upcoming', 'ongoing'].includes(e.status) && <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/exams/${e._id}/admit-cards`)}>Admit Cards</button>}
              <button className="edit-only btn btn-ghost btn-sm" onClick={() => openEdit(e)}>Edit</button>
              {!e.resultsEntered
                ? <button className="edit-only btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => act(`Delete "${e.name}"?`, () => examAPI.delete(e._id), 'Exam deleted')}>Delete</button>
                : !e.isResultPublished && e.status !== 'cancelled' && <button className="edit-only btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => act(`Cancel "${e.name}"?`, () => examAPI.update(e._id, { status: 'cancelled' }), 'Exam cancelled')}>Cancel</button>}
            </div>
            {e.isResultPublished && <div style={{ marginTop: 10 }}><span className="badge badge-success">Results published</span></div>}
          </div>
        ))}</div>
      )}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Exam' : 'Create Exam'} size="modal-lg" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></>}>
        {form && <>
          {form.locked && <div className="note note-info">Marks are already entered, so the class, subjects and maximum marks cannot change.</div>}
          <div className="form-grid">
            <Field label="Exam name" required value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="First Unit Test" />
            <Field label="Type" value={form.examType} onChange={v => setForm(f => ({ ...f, examType: v }))} options={TYPES} />
            <Field label="Class" required full disabled={form.locked} value={form.classId} onChange={pickClass} options={[{ value: '', label: 'Select class' }, ...classes.map(c => ({ value: c._id, label: c.name }))]} />
            <Field label="Start date" type="date" value={form.startDate} onChange={v => setForm(f => ({ ...f, startDate: v }))} />
            <Field label="End date" type="date" min={form.startDate} value={form.endDate} onChange={v => setForm(f => ({ ...f, endDate: v }))} />
          </div>
          <div className="table-wrapper"><table>
            <thead><tr><th>Subject</th><th>Max</th><th>Pass</th><th>Date</th><th>Time</th><th /></tr></thead>
            <tbody>{form.subjects.map((s, i) => (
              <tr key={i}>
                <td><input className="form-input" style={{ minWidth: 130 }} aria-label="Subject" disabled={form.locked} value={s.subjectName} onChange={e => setSubject(i, 'subjectName', e.target.value)} /></td>
                <td><input className="form-input" style={{ width: 76 }} type="number" aria-label="Maximum marks" disabled={form.locked} value={s.maxMarks} onChange={e => setSubject(i, 'maxMarks', e.target.value)} /></td>
                <td><input className="form-input" style={{ width: 76 }} type="number" aria-label="Pass marks" disabled={form.locked} value={s.passMarks} onChange={e => setSubject(i, 'passMarks', e.target.value)} /></td>
                <td><input className="form-input" type="date" aria-label="Exam date" value={s.examDate} onChange={e => setSubject(i, 'examDate', e.target.value)} /></td>
                <td><input className="form-input" type="time" aria-label="Start time" value={s.startTime} onChange={e => setSubject(i, 'startTime', e.target.value)} /></td>
                <td>{!form.locked && form.subjects.length > 1 && <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove subject" onClick={() => setForm(f => ({ ...f, subjects: f.subjects.filter((_, j) => j !== i) }))}><Icon e="✕" size={16} /></button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!form.locked && <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={() => setForm(f => ({ ...f, subjects: [...f.subjects, blankSubject()] }))}>+ Add subject</button>}
        </>}
      </Modal>
    </div>
  );
}
