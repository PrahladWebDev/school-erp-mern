import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { examAPI } from '../../api';
import { Card, PageLoader } from '../../components/common';
import { Field } from '../../components/common/forms';
import { inr, errMsg, downloadPdf } from '../../utils/helpers';

export default function AdmitCardsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [data, setData] = useState(null);
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => Promise.all([examAPI.getById(id), examAPI.getAdmitCards(id)]).then(([e, a]) => {
    setExam(e.data.data.exam); setData(a.data.data); setNote(a.data.data.note);
    setChosen(a.data.data.students.filter(s => !s.overdue).map(s => s._id)); // dues cleared
  }).catch(err => { toast.error(errMsg(err)); navigate('/admin/exams'); }), [id, navigate]);
  useEffect(() => { load(); }, [load]);
  if (!data) return <PageLoader />;

  const run = async (fn) => { setBusy(true); try { await fn(); } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); } };
  const save = (body) => run(async () => { toast.success((await examAPI.updateAdmitCards(id, body)).data.message); await load(); });
  const print = () => {
    const dues = data.students.filter(s => s.overdue && chosen.includes(s._id)).length;
    if (dues && !window.confirm(`${dues} selected students have overdue fees. Print their cards anyway?`)) return;
    run(() => downloadPdf(examAPI.getAdmitCardsPdf(id, chosen), `admit-cards-${exam.name}.pdf`));
  };
  const pending = data.students.filter(s => s.overdue);
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Admit Cards</h1><p>{exam.name} · {exam.className}</p></div>
        <div className="row-actions">
          <button className="btn btn-ghost" onClick={() => navigate('/admin/exams')}>← Back</button>
          <button className="btn btn-outline" disabled={busy} onClick={() => save({ released: !data.released, note })}>{data.released ? 'Hide from Families' : 'Release to Families'}</button>
          <button className="btn btn-primary" disabled={busy || !chosen.length} onClick={print}><Icon e="🖨" size={16} /> Print ({chosen.length})</button>
        </div>
      </div>
      {data.missingDates.length > 0 && <div className="note note-warning"><span>Exam date missing for:</span> {data.missingDates.join(', ')}</div>}
      {data.released && <div className="note note-info">Released. Families can download the card when no fee is overdue.</div>}
      <Card title="Instructions on the card" className="mb-4" action={<button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save({ note })}>Save</button>}>
        <Field label="Instructions" type="textarea" maxLength={500} value={note} onChange={setNote} placeholder="Bring this card to every exam. Reach 15 minutes early." />
      </Card>
      <Card title={`Students (${data.students.length})`} action={<span style={{ fontSize: '0.95rem', color: pending.length ? 'var(--danger)' : 'var(--success)' }}>{pending.length ? `${pending.length} with overdue fees` : 'All fees cleared'}</span>}>
        <div className="table-wrapper"><table>
          <thead><tr><th><input type="checkbox" aria-label="Select all" checked={!!chosen.length && chosen.length === data.students.length} onChange={e => setChosen(e.target.checked ? data.students.map(s => s._id) : [])} /></th><th>Roll</th><th>Student</th><th>Section</th><th>Fees</th></tr></thead>
          <tbody>{data.students.map(s => <tr key={s._id}>
            <td><input type="checkbox" aria-label={s.name} checked={chosen.includes(s._id)} onChange={() => setChosen(c => (c.includes(s._id) ? c.filter(x => x !== s._id) : [...c, s._id]))} /></td>
            <td>{s.rollNumber || '—'}</td><td><strong>{s.name}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{s.admissionNumber}</div></td><td>{s.section || '—'}</td>
            <td>{s.overdue ? <><span className="badge badge-danger">Overdue</span> {inr(s.overdue)}</> : <span className="badge badge-success">Cleared</span>}</td></tr>)}
          {!data.students.length && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>No active students in this class.</td></tr>}</tbody></table></div>
      </Card>
    </div>
  );
}
