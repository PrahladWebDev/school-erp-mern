import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { scholarshipAPI } from '../../api';
import { Card, PageLoader, EmptyState, Modal } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { inr, fmtDate, titleCase, errMsg } from '../../utils/helpers';

const TYPES = ['merit', 'need_based', 'sports', 'cultural', 'government', 'other'].map(t => ({ value: t, label: titleCase(t) }));
const STATUSES = ['applied', 'under_review', 'approved', 'rejected', 'received'].map(t => ({ value: t, label: titleCase(t) }));
const COLOR = { applied: 'info', under_review: 'warning', approved: 'success', rejected: 'danger', received: 'primary' };

export default function ScholarshipsPage() {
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
    try { await scholarshipAPI.create({ ...form, amount: Number(form.amount) }); toast.success('Scholarship created'); setForm(null); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };
  const apply = async () => {
    if (!student) return toast.error('Select a student');
    try { await scholarshipAPI.apply(applyTo._id, { studentId: student._id }); toast.success('Application added'); setApplyTo(null); setStudent(null); load(); }
    catch (err) { toast.error(errMsg(err)); }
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
        <button className="btn btn-primary" onClick={() => setForm({ name: '', type: 'merit', amount: '', criteria: '', applicationDeadline: '', description: '' })}>+ Create Scholarship</button>
      </div>
      {!list.length ? <EmptyState icon="🎓" title="No scholarships" /> : list.map(s => (
        <Card key={s._id} className="mb-4" title={s.name} action={<button className="btn btn-outline btn-sm" onClick={() => setApplyTo(s)}>+ Add Student</button>}>
          <p style={{ fontSize: '0.875rem', color: 'var(--gray-500)', margin: '0 0 10px' }}>
            {titleCase(s.type)} · {inr(s.amount)}{s.applicationDeadline && ` · last date ${fmtDate(s.applicationDeadline)}`}{s.criteria && ` · ${s.criteria}`}{s.description && <><br />{s.description}</>}
          </p>
          {s.applications?.length > 0 && <div className="table-wrapper"><table>
            <thead><tr><th>Student</th><th>Applied</th><th>Status</th><th>Change status</th></tr></thead>
            <tbody>{s.applications.map(a => (
              <tr key={a._id}><td><strong>{a.studentName}</strong></td><td>{fmtDate(a.appliedDate)}</td>
                <td><span className={`badge badge-${COLOR[a.status]}`}>{titleCase(a.status)}</span></td>
                <td><select className="form-select" style={{ width: 160 }} aria-label={`Status for ${a.studentName}`} value={a.status} onChange={e => setStatus(s, a, e.target.value)}>{STATUSES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td></tr>
            ))}</tbody>
          </table></div>}
        </Card>
      ))}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title="Create Scholarship" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" onClick={save}>Create</button></>}>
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
