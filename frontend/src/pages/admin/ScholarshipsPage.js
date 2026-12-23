import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { scholarshipAPI } from '../../api';
import { Card, PageLoader, EmptyState, Modal } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { inr, fmtDate, dateInput, titleCase, errMsg } from '../../utils/helpers';

const TYPES = ['merit', 'need_based', 'sports', 'cultural', 'government', 'other'].map(t => ({ value: t, label: titleCase(t) }));
const STATUSES = ['applied', 'under_review', 'approved', 'rejected', 'received'].map(t => ({ value: t, label: titleCase(t) }));
const COLOR = { applied: 'info', under_review: 'warning', approved: 'success', rejected: 'danger', received: 'primary' };

export default function ScholarshipsPage() {
  const old = useSelector(s => !!s.auth.school?.oldSession);
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [applyTo, setApplyTo] = useState(null);
  const [student, setStudent] = useState(null);

  const load = () => scholarshipAPI.getAll({}).then(r => setList(r.data.data.scholarships || []))
    .catch(() => toast.error('Failed to load scholarships')).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!form.name.trim() || !(Number(form.amount) > 0)) return toast.error('Name and amount are required');
    const { _id, ...body } = { ...form, amount: Number(form.amount) };
    try { if (_id) await scholarshipAPI.update(_id, body); else await scholarshipAPI.create(body); toast.success(_id ? 'Scholarship updated' : 'Scholarship created'); setForm(null); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  const apply = async () => {
    if (!student) return toast.error('Select a student');
    try { await scholarshipAPI.apply(applyTo._id, { studentId: student._id }); toast.success('Application added'); setApplyTo(null); setStudent(null); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  const toggle = async (s) => {
    try { await scholarshipAPI.update(s._id, { isActive: !s.isActive }); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  const setStatus = async (s, a, status) => {
    try { await scholarshipAPI.updateApplication(s._id, a._id, { status, ...(status === 'received' && { amountReceived: s.amount }) }); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };

  if (loading) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Scholarships</h1></div>
        <button className="edit-only btn btn-primary" onClick={() => setForm({ name: '', type: 'merit', amount: '', criteria: '', applicationDeadline: '', description: '' })}>+ Create Scholarship</button>
      </div>
      {!list.length ? <EmptyState icon="🎓" title="No scholarships" /> : list.map(s => (
        <Card key={s._id} className="mb-4" title={s.name} action={<div className="row-actions">
          {!s.isActive && <span className="badge badge-gray">Closed</span>}
          <button className="edit-only btn btn-ghost btn-sm" onClick={() => setForm({ _id: s._id, name: s.name, type: s.type, amount: s.amount, criteria: s.criteria || '', applicationDeadline: dateInput(s.applicationDeadline), description: s.description || '' })}>Edit</button>
          <button className="edit-only btn btn-ghost btn-sm" onClick={() => toggle(s)}>{s.isActive ? 'Close' : 'Open again'}</button>
          {s.isActive && <button className="edit-only btn btn-outline btn-sm" onClick={() => setApplyTo(s)}>+ Add Student</button>}
        </div>}>
          <p style={{ fontSize: '0.97rem', color: 'var(--gray-500)', margin: '0 0 10px' }}>
            {titleCase(s.type)} · {inr(s.amount)}{s.applicationDeadline && ` · last date ${fmtDate(s.applicationDeadline)}`}{s.criteria && ` · ${s.criteria}`}{s.description && <><br />{s.description}</>}
          </p>
          {s.applications?.length > 0 && <div className="table-wrapper"><table>
            <thead><tr><th>Student</th><th>Applied</th><th>Status</th><th>Change status</th></tr></thead>
            <tbody>{s.applications.map(a => (
              <tr key={a._id}><td><strong>{a.studentName}</strong></td><td>{fmtDate(a.appliedDate)}</td>
                <td><span className={`badge badge-${COLOR[a.status]}`}>{titleCase(a.status)}</span></td>
                <td><select className="form-select" disabled={old} style={{ width: 160 }} aria-label={`Status for ${a.studentName}`} value={a.status} onChange={e => setStatus(s, a, e.target.value)}>{STATUSES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td></tr>
            ))}</tbody>
          </table></div>}
        </Card>
      ))}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Scholarship' : 'Create Scholarship'} footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>{form?._id ? 'Save' : 'Create'}</button></>}>
        {form && <div className="form-grid">
          <Field label="Name" required full value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
          <Field label="Type" value={form.type} onChange={v => setForm(f => ({ ...f, type: v }))} options={TYPES} />
          <Field label="Amount (₹)" required type="number" min="1" value={form.amount} onChange={v => setForm(f => ({ ...f, amount: v }))} />
          <Field label="Last date to apply" type="date" value={form.applicationDeadline} onChange={v => setForm(f => ({ ...f, applicationDeadline: v }))} />
          <Field label="Who can apply" value={form.criteria} onChange={v => setForm(f => ({ ...f, criteria: v }))} />
          <Field label="Description" full type="textarea" value={form.description} onChange={v => setForm(f => ({ ...f, description: v }))} />
        </div>}
      </Modal>
      <Modal isOpen={!!applyTo} onClose={() => { setApplyTo(null); setStudent(null); }} title={applyTo?.name} footer={<button className="btn btn-primary" onClick={apply}>Add Application</button>}>
        <StudentPicker value={student} onChange={setStudent} />
      </Modal>
    </div>
  );
}
