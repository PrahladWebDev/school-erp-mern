import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import toast from 'react-hot-toast';
import { superAdminAPI } from '../../api';
import { Card, PageLoader, Modal, Tabs, Pagination } from '../../components/common';
import { Field } from '../../components/common/forms';
import { inr, fmtDate, dateInput, titleCase, errMsg, downloadPdf } from '../../utils/helpers';

const STATUS = { active: ['Active', 'success'], expiring: ['Ending soon', 'warning'], grace: ['Grace period', 'danger'], expired: ['Locked', 'danger'] };
const MODES = ['upi', 'bank_transfer', 'cash', 'cheque', 'online'].map(m => ({ value: m, label: titleCase(m) }));

// Shown on the contact and policy pages, and to schools paying for a plan
function YourDetails() {
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { superAdminAPI.getPlatformInfo().then(r => setF(r.data.data.info)).catch(err => toast.error(errMsg(err))); }, []);
  if (!f) return <PageLoader />;
  const field = (k) => ({ value: f[k], onChange: v => setF(x => ({ ...x, [k]: v })) });
  const save = async () => {
    setSaving(true);
    try { toast.success((await superAdminAPI.savePlatformInfo(f)).data.message); } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  return <>
    <div className="note note-info">Everybody can see the name, email, phone and address on the Contact page. Schools see the UPI ID when they pay for a plan.</div>
    <div className="form-grid">
      <Field label="Business or your name" {...field('businessName')} />
      <Field label="Email" type="email" {...field('contactEmail')} />
      <Field label="Phone" type="tel" {...field('contactPhone')} />
      <Field label="Address" {...field('address')} />
      <Field label="Your UPI ID" {...field('upiId')} placeholder="name@sbi" />
      <Field label="Name on the UPI account" {...field('upiName')} />
    </div>
    <button className="btn btn-primary mb-4" disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
  </>;
}

export default function BillingPage() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('schools');
  const [renew, setRenew] = useState(null);
  const [plan, setPlan] = useState(null);
  const [end, setEnd] = useState(null);
  const [inv, setInv] = useState({ invoices: [], pagination: {} });
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => superAdminAPI.getBilling().then(r => setData(r.data.data)).catch(err => toast.error(errMsg(err))), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (tab === 'invoices') superAdminAPI.getInvoices({ page, limit: 25 }).then(r => setInv(r.data.data)).catch(err => toast.error(errMsg(err))); }, [tab, page]);
  if (!data) return <PageLoader />;

  const act = async (fn, close) => {
    setSaving(true);
    try { toast.success((await fn()).data.message); close(null); load(); } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const price = (f) => data.plans.find(p => p._id === f.plan)?.[`${f.cycle}Price`] ?? 0;
  const change = (k) => (v) => setRenew(f => { const n = { ...f, [k]: v }; if (k === 'plan' || k === 'cycle') n.amount = price(n); return n; });
  const openRenew = (s) => { const f = { id: s._id, name: s.name, currentEnd: s.endDate || '', plan: s.plan || 'basic', cycle: 'yearly', paymentMode: 'upi', reference: '' }; setRenew({ ...f, amount: price(f) }); };
  const attention = data.schools.filter(s => s.status !== 'active').length;
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Billing</h1><p>Plans, renewals and payments of all schools</p></div></div>
      {attention > 0 && <div className="note note-warning">{attention === 1 ? '1 school needs' : `${attention} schools need`} a renewal now or soon.</div>}
      <Tabs tabs={[{ key: 'schools', label: '🏫 Schools' }, { key: 'plans', label: '📦 Plans' }, { key: 'invoices', label: '🧾 Payments' }, { key: 'details', label: '👤 Your Details' }]} activeTab={tab} onTab={setTab} />
      <Card>{tab === 'details' && <YourDetails />}<div className="table-wrapper">
        {tab === 'schools' && <table><thead><tr><th>School</th><th>Plan</th><th>Students</th><th>Ends on</th><th>Status</th><th /></tr></thead>
          <tbody>{data.schools.map(s => <tr key={s._id}>
            <td><strong>{s.name}</strong><div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{s.schoolCode} · {s.adminEmail}</div></td>
            <td>{titleCase(s.plan)}</td><td>{s.usage.students} / {s.maxStudents}</td>
            <td>{s.endDate ? fmtDate(s.endDate) : 'No end date'}{s.daysLeft !== null && <div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{s.daysLeft >= 0 ? `${s.daysLeft} days left` : `${-s.daysLeft} days ago`}</div>}</td>
            <td><span className={`badge badge-${STATUS[s.status][1]}`}>{STATUS[s.status][0]}</span></td>
            <td><div className="row-actions"><button className="btn btn-primary btn-sm" onClick={() => openRenew(s)}>Renew</button><button className="btn btn-ghost btn-sm" onClick={() => setEnd({ id: s._id, name: s.name, endDate: dateInput(s.endDate) })}>End Date</button></div></td></tr>)}</tbody></table>}
        {tab === 'plans' && <table><thead><tr><th>Plan</th><th>Monthly</th><th>Yearly</th><th>Students</th><th>Teachers</th><th>Status</th><th /></tr></thead>
          <tbody>{data.plans.map(p => <tr key={p._id}><td><strong>{p.name}</strong></td><td>{inr(p.monthlyPrice)}</td><td>{inr(p.yearlyPrice)}</td><td>{p.maxStudents}</td><td>{p.maxTeachers}</td>
            <td>{p.isActive ? <span className="badge badge-success">Shown</span> : <span className="badge badge-gray">Hidden</span>}</td><td><button className="btn btn-ghost btn-sm" onClick={() => setPlan(p)}>Edit</button></td></tr>)}</tbody></table>}
        {tab === 'invoices' && <table><thead><tr><th>Receipt</th><th>School</th><th>Plan</th><th>Period</th><th>Mode</th><th>Amount</th><th /></tr></thead>
          <tbody>{inv.invoices.map(i => <tr key={i._id}><td>{i.invoiceNumber}</td><td>{i.schoolName}</td><td>{i.planName}</td><td>{fmtDate(i.periodStart)} – {fmtDate(i.periodEnd)}</td><td>{titleCase(i.paymentMode)}</td><td><strong>{inr(i.amount)}</strong></td>
            <td><button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(superAdminAPI.getInvoice(i.invoiceNumber), `${i.invoiceNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> PDF</button></td></tr>)}
          {!inv.invoices.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--gray-500)' }}>No payments yet.</td></tr>}</tbody></table>}
      </div>{tab === 'invoices' && <Pagination page={page} pages={inv.pagination.pages} onPage={setPage} />}</Card>

      <Modal isOpen={!!renew} onClose={() => setRenew(null)} title={`Renew: ${renew?.name}`} footer={<><button className="btn btn-ghost" onClick={() => setRenew(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={() => { const { id, name, ...body } = renew; act(() => superAdminAPI.renewSchool(id, body), setRenew); }}>{saving ? 'Saving...' : 'Record Payment'}</button></>}>
        {renew && <div className="form-grid">
          <Field label="Plan" value={renew.plan} onChange={change('plan')} options={data.plans.map(p => ({ value: p._id, label: p.name }))} />
          <Field label="Billing" value={renew.cycle} onChange={change('cycle')} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
          <Field label="Amount received (₹)" type="number" min={0} value={renew.amount} onChange={change('amount')} />
          <Field label="Payment mode" value={renew.paymentMode} onChange={change('paymentMode')} options={MODES} />
          <Field label="Reference" full value={renew.reference} onChange={change('reference')} hint="Renewing early adds to the days that are left." />
        </div>}
      </Modal>
      <Modal isOpen={!!end} onClose={() => setEnd(null)} title={`End Date: ${end?.name}`} footer={<><button className="btn btn-ghost" onClick={() => setEnd(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={() => act(() => superAdminAPI.setEndDate(end.id, end.endDate), setEnd)}>Save</button></>}>
        {end && <Field label="Subscription ends on" type="date" value={end.endDate} onChange={v => setEnd(e => ({ ...e, endDate: v }))} hint="The school locks 7 days after this date. Leave blank and it never locks." />}
      </Modal>
      <Modal isOpen={!!plan} onClose={() => setPlan(null)} title="Edit Plan" footer={<><button className="btn btn-ghost" onClick={() => setPlan(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={() => act(() => superAdminAPI.updatePlan(plan._id, plan), setPlan)}>Save</button></>}>
        {plan && <div className="form-grid">
          <Field label="Name" full value={plan.name} onChange={v => setPlan(p => ({ ...p, name: v }))} />
          {[['monthlyPrice', 'Monthly price (₹)'], ['yearlyPrice', 'Yearly price (₹)'], ['maxStudents', 'Maximum students'], ['maxTeachers', 'Maximum teachers']].map(([k, l]) => <Field key={k} label={l} type="number" min={0} value={plan[k]} onChange={v => setPlan(p => ({ ...p, [k]: v }))} />)}
          <Field label="Show to schools" value={plan.isActive ? 'yes' : 'no'} onChange={v => setPlan(p => ({ ...p, isActive: v === 'yes' }))} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
        </div>}
      </Modal>
    </div>
  );
}
