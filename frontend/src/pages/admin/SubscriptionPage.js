import React, { useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import toast from 'react-hot-toast';
import { schoolAPI } from '../../api';
import { Card, PageLoader, ProgressBar } from '../../components/common';
import PlanPayModal from '../../components/common/PlanPayModal';
import { inr, fmtDate, titleCase, errMsg, downloadPdf } from '../../utils/helpers';

const STATUS = { active: ['Active', 'success'], expiring: ['Ending soon', 'warning'], grace: ['Expired, grace period', 'danger'], expired: ['Expired', 'danger'] };

export default function SubscriptionPage() {
  const [data, setData] = useState(null);
  const [cycle, setCycle] = useState('yearly');
  const [pay, setPay] = useState(null);
  useEffect(() => { schoolAPI.getSubscription().then(r => setData(r.data.data)).catch(err => toast.error(errMsg(err))); }, []);
  if (!data) return <PageLoader />;
  const { current, plans, usage, invoices } = data;
  const [label, color] = STATUS[current.status];
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Subscription</h1><p>Your school's plan and payments</p></div></div>
      <Card title="Current Plan" action={<span className={`badge badge-${color}`}>{label}</span>}>
        <div className="grid-3">
          <div><div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{titleCase(current.planName)}</div>
            <div style={{ color: 'var(--gray-500)', fontSize: '0.97rem' }}>{current.endDate ? <><span>{current.daysLeft >= 0 ? 'Valid until' : 'Ended on'}</span> {fmtDate(current.endDate)}</> : 'No end date'}</div></div>
          <div><div style={{ fontSize: '0.95rem' }}><span>Students</span> {usage.students} / {current.maxStudents}</div><ProgressBar value={usage.students} max={current.maxStudents} type="success" /></div>
          <div><div style={{ fontSize: '0.95rem' }}><span>Teachers</span> {usage.teachers} / {current.maxTeachers}</div><ProgressBar value={usage.teachers} max={current.maxTeachers} type="success" /></div>
        </div>
        {['expiring', 'grace'].includes(current.status) && <div className="note note-warning mt-4">Renew before the grace period ends. After that, all logins of the school are locked. No data is deleted.</div>}
      </Card>
      <Card title="Plans" className="mt-4" action={<div className="seg">{['monthly', 'yearly'].map(c => <button key={c} className={cycle === c ? 'on' : ''} onClick={() => setCycle(c)}>{titleCase(c)}</button>)}</div>}>
        <div className="grid-3">{plans.map(p => (
          <div key={p._id} className="card" style={{ border: p._id === current.planName ? '2px solid var(--primary)' : '1px solid var(--gray-200)' }}>
            <strong>{p.name}</strong><div style={{ fontSize: '1.4rem', fontWeight: 700, margin: '6px 0' }}>{inr(p[`${cycle}Price`])}</div>
            <div style={{ fontSize: '0.95rem', color: 'var(--gray-500)', marginBottom: 12 }}>{p.maxStudents} <span>students</span> · {p.maxTeachers} <span>teachers</span></div>
            {p[`${cycle}Price`] > 0 && <button className="btn btn-primary btn-sm" disabled={usage.students > p.maxStudents} onClick={() => schoolAPI.getHowToPay(p._id, cycle).then(r => setPay(r.data.data)).catch(err => toast.error(errMsg(err)))}>How to Pay</button>}
          </div>))}</div>
        <p style={{ fontSize: '0.92rem', color: 'var(--gray-500)', marginTop: 12 }}>The plan starts when the ERP provider records your payment.</p>
      </Card>
      {invoices.length > 0 && <Card title="Payments" className="mt-4"><div className="table-wrapper"><table>
        <thead><tr><th>Receipt</th><th>Plan</th><th>Period</th><th>Amount</th><th /></tr></thead>
        <tbody>{invoices.map(i => <tr key={i._id}><td>{i.invoiceNumber}</td><td>{i.planName}</td><td>{fmtDate(i.periodStart)} – {fmtDate(i.periodEnd)}</td><td><strong>{inr(i.amount)}</strong></td>
          <td><button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(schoolAPI.getInvoice(i.invoiceNumber), `${i.invoiceNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> PDF</button></td></tr>)}</tbody></table></div></Card>}
      {pay && <PlanPayModal data={pay} onClose={() => setPay(null)} />}
    </div>
  );
}
