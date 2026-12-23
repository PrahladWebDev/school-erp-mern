import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { examAPI } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { errMsg, nameOf } from '../../utils/helpers';

// Marks sheet, used by the admin and by teachers (for their own subjects)
export default function ExamMarksPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, school } = useSelector(s => s.auth);
  const [sheet, setSheet] = useState(null);
  const [marks, setMarks] = useState({}); // studentId → { subject: { value, absent } }
  const [dirty, setDirty] = useState(new Set());
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await examAPI.getMarks(id);
      const { exam, students, results } = data.data;
      const saved = new Map(results.map(r => [r.studentId, r]));
      setMarks(Object.fromEntries(students.map(s => [s._id, Object.fromEntries(exam.subjects.map(sub => {
        const m = saved.get(s._id)?.marks.find(x => x.subjectName === sub.subjectName);
        return [sub.subjectName, { value: m?.isAbsent ? '' : m?.marksObtained ?? '', absent: !!m?.isAbsent }];
      }))])));
      setSheet(data.data);
      setDirty(new Set());
    } catch (err) { toast.error(errMsg(err, 'Failed to load the marks sheet')); navigate(-1); }
  }, [id, navigate]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const warn = (e) => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!sheet) return <PageLoader />;
  const { exam, students, editableSubjects } = sheet;
  const locked = exam.isResultPublished && user?.role === 'teacher';
  const canEdit = (sub) => !locked && !school?.oldSession && editableSubjects.includes(sub);
  const isBad = (sub, m) => m.value !== '' && (Number(m.value) < 0 || Number(m.value) > sub.maxMarks);
  const set = (sid, sub, patch) => {
    setMarks(all => ({ ...all, [sid]: { ...all[sid], [sub]: { ...all[sid][sub], ...patch } } }));
    setDirty(d => new Set(d).add(sid));
  };

  const save = async () => {
    const wrong = students.find(s => exam.subjects.some(sub => isBad(sub, marks[s._id][sub.subjectName])));
    if (wrong) return toast.error(`Check the marks of ${nameOf(wrong)}`);
    setSaving(true);
    try {
      const { data } = await examAPI.enterMarks(id, {
        results: [...dirty].map(sid => ({
          studentId: sid,
          marks: exam.subjects.filter(s => canEdit(s.subjectName)).map(s => {
            const m = marks[sid][s.subjectName];
            return { subjectName: s.subjectName, marksObtained: m.value === '' ? null : Number(m.value), isAbsent: m.absent };
          })
        }))
      });
      toast.success(data.message);
      await load();
    } catch (err) { toast.error(errMsg(err, 'Failed to save marks')); }
    finally { setSaving(false); }
  };
  const back = () => { if (!dirty.size || window.confirm('Leave without saving the marks you changed?')) navigate(-1); };

  const blanks = students.reduce((n, s) => n + exam.subjects.filter(sub => { const m = marks[s._id][sub.subjectName]; return !m.absent && m.value === ''; }).length, 0);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>{exam.name}</h1><p>{exam.classId?.name} · {students.length} students · {blanks ? `${blanks} marks still blank` : 'all marks entered'}</p></div>
        <div className="row-actions">
          <button className="btn btn-ghost" onClick={back}>← Back</button>
          <button className="edit-only btn btn-primary" onClick={save} disabled={saving || !dirty.size}>{saving ? 'Saving...' : dirty.size ? `Save Marks (${dirty.size} changed)` : 'Saved'}</button>
        </div>
      </div>

      {locked && <div className="note note-info">Results are published, so only the admin can change marks now.</div>}
      {!editableSubjects.length && <div className="note note-warning">You are not set as class teacher or subject teacher for this class. Ask the admin to add you on the Classes page.</div>}
      {exam.isResultPublished && !locked && !school?.oldSession && <div className="note note-warning">These results are published. Students and parents see any change at once.</div>}

      <Card>
        {!students.length ? <p style={{ textAlign: 'center', padding: 32, color: 'var(--gray-500)' }}>No active students in this class for {exam.academicYear}.</p> : (
          <div className="table-wrapper"><table>
            <thead><tr><th>Roll</th><th>Student</th>
              {exam.subjects.map(s => <th key={s.subjectName}>{s.subjectName}<div style={{ fontSize: '0.85rem', fontWeight: 400 }}>Max {s.maxMarks}, pass {s.passMarks}</div></th>)}
              <th>Total</th></tr></thead>
            <tbody>{students.map(s => (
              <tr key={s._id}>
                <td>{s.rollNumber}</td>
                <td style={{ whiteSpace: 'nowrap' }}><strong>{nameOf(s)}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{s.admissionNumber}{s.section && ` · ${s.section}`}</div></td>
                {exam.subjects.map(sub => {
                  const m = marks[s._id][sub.subjectName];
                  if (!canEdit(sub.subjectName)) return <td key={sub.subjectName}>{m.absent ? 'AB' : m.value === '' ? '—' : m.value}</td>;
                  return (
                    <td key={sub.subjectName}><div style={{ display: 'flex', gap: 4 }}>
                      <input className="form-input" type="number" min="0" max={sub.maxMarks} step="any" disabled={m.absent} placeholder={m.absent ? 'AB' : ''}
                        style={{ width: 74, padding: '5px 8px', ...(isBad(sub, m) && { borderColor: 'var(--danger)', background: 'var(--danger-bg)' }) }}
                        aria-label={`${sub.subjectName} marks for ${nameOf(s)}`} value={m.value} onChange={e => set(s._id, sub.subjectName, { value: e.target.value })} />
                      <span className="seg"><button type="button" className={m.absent ? 'on' : ''} title="Absent" aria-pressed={m.absent} onClick={() => set(s._id, sub.subjectName, { absent: !m.absent, value: '' })}>AB</button></span>
                    </div></td>
                  );
                })}
                <td><strong>{exam.subjects.reduce((t, sub) => t + (Number(marks[s._id][sub.subjectName].value) || 0), 0)}</strong></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
