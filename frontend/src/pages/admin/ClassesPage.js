import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { classAPI, teacherAPI } from '../../api';
import { Modal, EmptyState, PageLoader } from '../../components/common';
import { Field } from '../../components/common/forms';
import { errMsg, nameOf, nextYear } from '../../utils/helpers';

const blankSubject = () => ({ name: '', teacherId: '', maxMarks: 100, passMarks: 35 });

export default function ClassesPage() {
  const navigate = useNavigate();
  const { school } = useSelector(s => s.auth);
  const current = school?.currentAcademicYear;
  const [year, setYear] = useState('');
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (current) setYear(y => y || current); }, [current]);
  const load = useCallback(() => {
    if (!year) return;
    classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || []))
      .catch(err => toast.error(errMsg(err, 'Failed to load classes'))).finally(() => setLoading(false));
  }, [year]);
  useEffect(() => { load(); }, [load]);
  // Every session that has classes, plus the current and next one
  const loadYears = useCallback(() => classAPI.getAll({ academicYear: 'all' })
    .then(r => setYears([...new Set(r.data.data.classes.map(c => c.academicYear))])).catch(() => {}), []);
  useEffect(() => { loadYears(); }, [loadYears]);
  useEffect(() => { teacherAPI.getAll({ limit: 500 }).then(r => setTeachers(r.data.data.teachers || [])).catch(() => {}); }, []);

  const yearList = [...new Set([...years, current, nextYear(current)])].filter(Boolean).sort();
  const teacherOptions = [{ value: '', label: 'Not set' }, ...teachers.map(t => ({ value: t._id, label: nameOf(t) }))];

  const save = async () => {
    if (!form.name.trim()) return toast.error('Class name is required');
    setSaving(true);
    const body = {
      name: form.name, academicYear: year, capacity: Number(form.capacity) || 50, classTeacher: form.classTeacher,
      sections: form.sections.split(',').map(s => s.trim()).filter(Boolean),
      subjects: form.subjects.map(s => ({ ...s, maxMarks: Number(s.maxMarks) || 100, passMarks: Number(s.passMarks) || 0 }))
    };
    try {
      if (form._id) await classAPI.update(form._id, body); else await classAPI.create(body);
      toast.success('Class saved'); setForm(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const rollover = async () => {
    const toYear = window.prompt(`Copy all ${year} classes, with sections, subjects and teachers, to which session?`, year === current ? nextYear(year) : current);
    if (!toYear) return;
    try { const { data } = await classAPI.rollover({ fromYear: year, toYear: toYear.trim() }); toast.success(data.message); await loadYears(); setYear(toYear.trim()); }
    catch (err) { toast.error(errMsg(err)); }
  };
  const remove = async (c) => {
    if (!window.confirm(`Remove ${c.name} from ${year}?`)) return;
    try { await classAPI.delete(c._id); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  const setSubject = (i, k, v) => setForm(f => ({ ...f, subjects: f.subjects.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Classes</h1><p>{classes.length} classes in {year}</p></div>
        <div className="row-actions">
          <select className="edit-only form-select" style={{ width: 150 }} aria-label="Academic year" value={year} onChange={e => setYear(e.target.value)}>
            {yearList.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="edit-only btn btn-outline" disabled={!classes.length} onClick={rollover}>Copy to Another Year</button>
          <button className="edit-only btn btn-primary" onClick={() => setForm({ name: '', sections: 'A', capacity: 50, classTeacher: '', subjects: [blankSubject()] })}>+ Add Class</button>
        </div>
      </div>

      {loading ? <PageLoader /> : !classes.length ? <EmptyState icon="🏛️" title={`No classes in ${year}`} description="Add a class, or pick an older session above and copy its classes here." /> : (
        <div className="grid-3">{classes.map(c => (
          <div key={c._id} className="card" style={{ borderTop: '4px solid var(--primary)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <h3 style={{ fontSize: '1.15rem' }}>{c.name}</h3>
              <div style={{ textAlign: 'right' }}><strong style={{ fontSize: '1.3rem' }}>{c.studentCount}</strong><div style={{ fontSize: '0.85rem', color: 'var(--gray-500)' }}>students</div></div>
            </div>
            <div style={{ fontSize: '0.83rem', color: 'var(--gray-500)', lineHeight: 1.8, margin: '6px 0 12px' }}>
              <div>Sections: {c.sections?.join(', ') || 'none'}</div>
              <div>Class teacher: {c.classTeacher ? nameOf(c.classTeacher) : 'not set'}</div>
              <div>Subjects: {c.subjects?.map(s => s.name).join(', ') || 'not set'}</div>
            </div>
            <div className="row-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/students?classId=${c._id}`)}>Students</button>
              <button className="edit-only btn btn-ghost btn-sm" onClick={() => setForm({
                _id: c._id, name: c.name, sections: (c.sections || []).join(', '), capacity: c.capacity || 50, classTeacher: c.classTeacher?._id || '',
                subjects: c.subjects?.length ? c.subjects.map(s => ({ name: s.name, teacherId: s.teacherId || '', maxMarks: s.maxMarks, passMarks: s.passMarks })) : [blankSubject()]
              })}>Edit</button>
              {!c.studentCount && <button className="edit-only btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => remove(c)}>Remove</button>}
            </div>
          </div>
        ))}</div>
      )}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Class' : 'Add Class'} size="modal-lg" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></>}>
        {form && <>
          <div className="form-grid">
            <Field label="Class name" required value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="Class 5" />
            <Field label="Sections" value={form.sections} onChange={v => setForm(f => ({ ...f, sections: v }))} placeholder="A, B, C" />
            <Field label="Class teacher" value={form.classTeacher} onChange={v => setForm(f => ({ ...f, classTeacher: v }))} options={teacherOptions} />
            <Field label="Capacity per section" type="number" value={form.capacity} onChange={v => setForm(f => ({ ...f, capacity: v }))} />
          </div>
          <div className="note note-info">The class teacher can enter marks for every subject. A subject teacher can enter marks only for that subject.</div>
          <div className="table-wrapper"><table>
            <thead><tr><th>Subject</th><th>Teacher</th><th>Max</th><th>Pass</th><th /></tr></thead>
            <tbody>{form.subjects.map((s, i) => (
              <tr key={i}>
                <td><input className="form-input" aria-label="Subject" value={s.name} onChange={e => setSubject(i, 'name', e.target.value)} placeholder="Mathematics" /></td>
                <td><select className="form-select" aria-label="Teacher" value={s.teacherId} onChange={e => setSubject(i, 'teacherId', e.target.value)}>{teacherOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                <td><input className="form-input" style={{ width: 76 }} type="number" aria-label="Maximum marks" value={s.maxMarks} onChange={e => setSubject(i, 'maxMarks', e.target.value)} /></td>
                <td><input className="form-input" style={{ width: 76 }} type="number" aria-label="Pass marks" value={s.passMarks} onChange={e => setSubject(i, 'passMarks', e.target.value)} /></td>
                <td><button type="button" className="btn btn-ghost btn-sm" aria-label="Remove subject" onClick={() => setForm(f => ({ ...f, subjects: f.subjects.filter((_, j) => j !== i) }))}><Icon e="✕" size={16} /></button></td>
              </tr>
            ))}</tbody>
          </table></div>
          <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={() => setForm(f => ({ ...f, subjects: [...f.subjects, blankSubject()] }))}>+ Add subject</button>
        </>}
      </Modal>
    </div>
  );
}
