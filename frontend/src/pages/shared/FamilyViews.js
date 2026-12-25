import React, { useCallback, useEffect, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { feesAPI, examAPI, finalReportAPI, leaveAPI, timetableAPI, libraryAPI, studentAPI } from '../../api';
import { Card, PageLoader, EmptyState, ProgressBar, Modal } from '../../components/common';
import { Field, useChildren, ChildPicker, NoChild } from '../../components/common/forms';
import FeePayModal from '../../components/common/FeePayModal';
import { ONLINE_STATUS } from '../admin/OnlinePayments';
import { inr, fmtDate, fmtDateTime, titleCase, errMsg, downloadPdf } from '../../utils/helpers';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// A student sees themself; a parent picks one of their children
function FamilyPage({ title, children }) {
  const { user } = useSelector(s => s.auth);
  return user?.role === 'parent' ? <ParentWrap title={title}>{children}</ParentWrap>
    : <div><div className="page-header"><div className="page-header-left"><h1>{title}</h1></div></div>{user?.profileId && children(user.profileId)}</div>;
}
function ParentWrap({ title, children }) {
  const kids = useChildren();
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>{title}</h1></div></div>
      {kids.loading ? <PageLoader /> : !kids.child ? <NoChild /> : <><ChildPicker {...kids} />{children(kids.child._id)}</>}
    </div>
  );
}

// ─── Fees ──────────────────────────────────────────────────────────────────────
const FEE_COLOR = { paid: 'success', partial: 'warning', pending: 'info', overdue: 'danger', waived: 'gray' };
function Fees({ studentId }) {
  const [data, setData] = useState(null);
  const [pay, setPay] = useState(null); // the fees being paid
  const [options, setOptions] = useState(null);
  const [online, setOnline] = useState([]);
  const load = useCallback(() => {
    feesAPI.getMyOnline(studentId).then(r => setOnline(r.data.data.payments)).catch(() => {});
    return feesAPI.getStudentFees(studentId).then(r => setData(r.data.data)).catch(err => { toast.error(errMsg(err, 'Failed to load fees')); setData({ fees: [], receipts: [], summary: {} }); });
  }, [studentId]);
  useEffect(() => { setData(null); setOnline([]); load(); }, [load]);
  useEffect(() => { feesAPI.getPayOptions().then(r => setOptions(r.data.data)).catch(() => {}); }, []);
  if (!data) return <PageLoader />;
  const { fees, receipts, summary } = data;
  const checking = new Set(online.filter(o => ['pending', 'processing', 'review'].includes(o.status)).flatMap(o => o.items.map(i => i.feePaymentId)));
  const canPay = options?.upi || options?.razorpay;
  const payable = fees.filter(f => f.dueAmount > 0 && !checking.has(f._id));
  const check = async (o) => {
    try { toast((await feesAPI.checkOnline(o._id)).data.message); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  return <>
    <div className="grid-3 mb-4">
      <div className="stat-card"><div className="stat-info"><div className="stat-value" style={{ color: 'var(--danger)' }}>{inr(summary.overdueAmount)}</div><div className="stat-label">Overdue now</div></div></div>
      <div className="stat-card"><div className="stat-info"><div className="stat-value">{inr(summary.dueAmount)}</div><div className="stat-label">Total due</div></div></div>
      <div className="stat-card"><div className="stat-info"><div className="stat-value" style={{ color: 'var(--success)' }}>{inr(summary.paidAmount)}</div><div className="stat-label">Paid</div></div></div>
    </div>
    {!fees.length ? <EmptyState icon="💳" title="No fees yet" /> : <Card title="Fees" action={canPay && payable.length > 1 && <button className="btn btn-primary btn-sm" onClick={() => setPay(payable.slice(0, 60))}>Pay Several</button>}>
      {options && !canPay && summary.dueAmount > 0 && <div className="note note-info">Please pay at the school office. This school does not take online payments yet.</div>}
      <div className="table-wrapper"><table>
        <thead><tr><th>Fee</th><th>Amount</th><th>Paid</th><th>Due</th><th>Due date</th><th>Status</th><th /></tr></thead>
        <tbody>{fees.map(f => (
          <tr key={f._id}><td><strong>{f.feeLabel || titleCase(f.feeType)}</strong>{f.discount > 0 && <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>Concession {inr(f.discount)}</div>}</td>
            <td>{inr(f.totalAmount + (f.lateFee || 0))}</td><td>{inr(f.paidAmount)}</td><td><strong>{inr(f.dueAmount)}</strong></td><td>{fmtDate(f.dueDate)}</td>
            <td><span className={`badge badge-${FEE_COLOR[f.status]}`}>{f.status}</span></td>
            <td>{checking.has(f._id) ? <span className="badge badge-warning">Being checked</span> : canPay && f.dueAmount > 0 && <button className="btn btn-primary btn-sm" onClick={() => setPay([f])}>Pay</button>}</td></tr>
        ))}</tbody></table></div>
    </Card>}
    {online.length > 0 && <Card title="Online Payments" className="mt-4">{online.map(o => (
      <div key={o._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
        <div><strong>{inr(o.amount)}</strong> · {o.items.map(i => i.label).join(', ')}
          <div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{fmtDateTime(o.createdAt)}{(o.utr || o.paymentId) && <> · <span translate="no">{o.utr || o.paymentId}</span></>}</div>
          {o.status === 'rejected' && o.note && <div style={{ fontSize: '0.9rem', color: 'var(--danger)' }}>{o.note}</div>}
          {o.status === 'review' && <div style={{ fontSize: '0.9rem', color: 'var(--danger)' }}>Your money was received. The school office will update the fee. Please do not pay again.</div>}</div>
        <div className="row-actions"><span className={`badge badge-${ONLINE_STATUS[o.status][1]}`}>{ONLINE_STATUS[o.status][0]}</span>
          {o.status === 'created' && <button className="btn btn-ghost btn-sm" onClick={() => check(o)}>Check</button>}</div>
      </div>
    ))}</Card>}
    {receipts.length > 0 && <Card title="Receipts" className="mt-4">{receipts.map(r => (
      <div key={r._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
        <div><strong>{r.receiptNumber}</strong> · {inr(r.totalAmount)}<div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{fmtDateTime(r.paymentDate)} · {titleCase(r.paymentMode)}{r.status === 'cancelled' && ' · cancelled'}</div></div>
        <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(feesAPI.getReceipt(r.receiptNumber), `${r.receiptNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Download</button>
      </div>
    ))}</Card>}
    {pay && <FeePayModal studentId={studentId} fees={pay} options={options} onClose={() => setPay(null)} onChanged={load} />}
  </>;
}

// ─── Results and upcoming exams ────────────────────────────────────────────────
const RESULT = { pass: ['PASS', 'var(--success)'], fail: ['FAIL', 'var(--danger)'], absent: ['ABSENT', 'var(--gray-500)'] };
function Results({ studentId }) {
  const [results, setResults] = useState(null);
  const [exams, setExams] = useState([]);
  const [finals, setFinals] = useState([]);
  useEffect(() => {
    setResults(null);
    finalReportAPI.getForStudent(studentId).then(r => setFinals(r.data.data.reports)).catch(() => setFinals([]));
    examAPI.getResults({ studentId }).then(r => setResults(r.data.data.results || [])).catch(err => { toast.error(errMsg(err, 'Failed to load results')); setResults([]); });
    examAPI.getAll({}).then(r => setExams((r.data.data.exams || []).filter(e => ['upcoming', 'ongoing'].includes(e.status)))).catch(() => {});
  }, [studentId]);
  if (!results) return <PageLoader />;
  const save = (request, name) => downloadPdf(request, name).catch(err => toast.error(errMsg(err), { duration: 6000 }));
  return <>
    {finals.map(f => (
      <Card key={f.classId} className="mb-4" title={`🎖️ ${f.className} · ${f.academicYear}`} action={<button className="btn btn-primary btn-sm" onClick={() => save(finalReportAPI.getCard(studentId, f.classId), 'final-report-card.pdf')}><Icon e="📄" size={16} /> Final Report Card</button>}>
        <span>Overall</span> <strong>{f.percentage}%</strong> · <span>Grade</span> <strong>{f.grade || '—'}</strong> · <span>Rank</span> <strong>{f.rank || '—'}</strong> · <span className={`badge badge-${f.result === 'pass' ? 'success' : 'danger'}`}>{titleCase(f.result)}</span>
      </Card>
    ))}
    {exams.map(e => (
      <Card key={e._id} className="mb-4" title={`${e.name} · ${e.className}`} action={e.admitCardsReleased && <button className="btn btn-primary btn-sm" onClick={() => save(examAPI.getAdmitCardsPdf(e._id, [studentId]), 'admit-card.pdf')}><Icon e="🎫" size={16} /> Admit Card</button>}>
        <div className="table-wrapper"><table><thead><tr><th>Subject</th><th>Date</th><th>Time</th><th>Marks</th></tr></thead>
          <tbody>{e.subjects.map(s => <tr key={s._id}><td>{s.subjectName}</td><td>{fmtDate(s.examDate || e.startDate)}</td><td>{s.startTime || '—'}</td><td>{s.maxMarks}</td></tr>)}</tbody></table></div>
      </Card>
    ))}
    {!results.length ? <EmptyState icon="📝" title="No results yet" description="Results appear here once the school publishes them." /> : results.map(r => {
      const [label, color] = RESULT[r.result] || ['PENDING', 'var(--gray-500)'];
      return (
        <Card key={r._id} className="mb-4" title={r.examName} action={<button className="btn btn-ghost btn-sm" onClick={() => save(examAPI.getReportCard(r.examId?._id, studentId), `report-card-${r.examName}.pdf`)}><Icon e="📄" size={16} /> Report Card</button>}>
          <div className="grid-4 mb-4">{[['Overall', `${r.obtainedPercentage}%`], ['Marks', `${r.totalMarks}/${r.totalMaxMarks}`], ['Result', label, color], ['Rank', r.rank || '—']].map(([l, v, c]) => (
            <div key={l} style={{ textAlign: 'center' }}><div style={{ fontSize: '1.5rem', fontWeight: 700, color: c }}>{v}</div><div style={{ fontSize: '0.92rem', color: 'var(--gray-500)' }}>{l}</div></div>
          ))}</div>
          <ProgressBar value={r.obtainedPercentage || 0} />
          <div className="table-wrapper mt-4"><table><thead><tr><th>Subject</th><th>Marks</th><th>Out of</th><th>Pass marks</th><th>Grade</th></tr></thead>
            <tbody>{r.marks.map(m => <tr key={m._id}><td><strong>{m.subjectName}</strong></td><td style={{ color: m.isAbsent || m.marksObtained < m.passMarks ? 'var(--danger)' : undefined }}>{m.isAbsent ? 'Absent' : m.marksObtained}</td><td>{m.maxMarks}</td><td>{m.passMarks}</td><td>{m.grade || '—'}</td></tr>)}</tbody></table></div>
        </Card>
      );
    })}
  </>;
}

// ─── Timetable ─────────────────────────────────────────────────────────────────
export function TimetableView({ schedule = [], showClass }) {
  const days = DAYS.map(d => [d, schedule.find(s => s.day === d)?.periods || []]).filter(([, p]) => p.length);
  if (!days.length) return <EmptyState icon="📅" title="No timetable yet" description="The school has not set the timetable." />;
  return days.map(([day, periods]) => (
    <Card key={day} title={day} className="mb-4"><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{periods.map((p, i) => (
      <div key={i} style={{ border: '1px solid var(--gray-200)', background: p.isBreak ? 'var(--gray-100)' : 'var(--gray-50)', borderRadius: 10, padding: '10px 14px', flex: '1 1 130px', maxWidth: 260 }}>
        <strong style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>{withIcon(p.isBreak ? `☕ ${p.breakLabel || 'Break'}` : p.subject)}</strong>
        <div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{p.startTime} – {p.endTime}</div>
        <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{showClass ? `${p.className || ''} ${p.section || ''}` : p.teacherName}</div>
      </div>
    ))}</div></Card>
  ));
}
function Timetable({ studentId }) {
  const [tt, setTt] = useState(undefined);
  useEffect(() => { setTt(undefined); timetableAPI.getMy({ studentId }).then(r => setTt(r.data.data.timetable)).catch(err => { toast.error(errMsg(err)); setTt(null); }); }, [studentId]);
  return tt === undefined ? <PageLoader /> : <TimetableView schedule={tt?.schedule} />;
}

// ─── Leave requests (student, parent or teacher) ───────────────────────────────
const LEAVE_TYPES = ['sick', 'medical', 'casual', 'family', 'emergency', 'other'].map(t => ({ value: t, label: titleCase(t) }));
const LEAVE_COLOR = { pending: 'warning', approved: 'success', rejected: 'danger', cancelled: 'gray' };
const NO_LEAVE = { fromDate: '', toDate: '', leaveType: 'sick', reason: '' };
export function MyLeaves({ studentId, mine }) {
  const [leaves, setLeaves] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => leaveAPI.getAll({ limit: 100, ...(studentId && { applicantId: studentId }), ...(mine && { mine: 'true' }) })
    .then(r => setLeaves(r.data.data.leaves || [])).catch(err => { toast.error(errMsg(err, 'Failed to load leaves')); setLeaves([]); }), [studentId, mine]);
  useEffect(() => { load(); }, [load]);
  const apply = async () => {
    if (!form.fromDate || !form.reason.trim()) return toast.error('Date and reason are required');
    setSaving(true);
    try { await leaveAPI.apply({ ...form, toDate: form.toDate || form.fromDate, studentId }); toast.success('Leave request sent'); setForm(null); load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const cancel = async (id) => {
    if (!window.confirm('Cancel this leave request?')) return;
    try { await leaveAPI.cancel(id); load(); } catch (err) { toast.error(errMsg(err)); }
  };
  if (!leaves) return <PageLoader />;
  return (
    <Card title="Leave requests" action={<button className="btn btn-primary btn-sm" onClick={() => setForm(NO_LEAVE)}>+ Apply Leave</button>}>
      {!leaves.length ? <p style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>No leave requests yet.</p> : <div className="table-wrapper"><table>
        <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
        <tbody>{leaves.map(l => <tr key={l._id}><td>{titleCase(l.leaveType)}</td><td>{fmtDate(l.fromDate)}{l.totalDays > 1 && ` to ${fmtDate(l.toDate)}`}</td><td>{l.totalDays}</td><td>{l.reason}</td>
          <td><span className={`badge badge-${LEAVE_COLOR[l.status]}`}>{l.status}</span>{l.rejectionReason && <div style={{ fontSize: '0.88rem', color: 'var(--danger)' }}>{l.rejectionReason}</div>}</td>
          <td>{l.status === 'pending' && <button className="btn btn-ghost btn-sm" onClick={() => cancel(l._id)}>Cancel</button>}</td></tr>)}</tbody></table></div>}
      <Modal isOpen={!!form} onClose={() => setForm(null)} title="Apply for Leave" footer={<><button className="btn btn-ghost" onClick={() => setForm(null)}>Close</button><button className="btn btn-primary" onClick={apply} disabled={saving}>{saving ? 'Sending...' : 'Send Request'}</button></>}>
        {form && <div className="form-grid">
          <Field label="From" required type="date" value={form.fromDate} onChange={v => setForm(f => ({ ...f, fromDate: v }))} />
          <Field label="To" type="date" min={form.fromDate} value={form.toDate} onChange={v => setForm(f => ({ ...f, toDate: v }))} hint="Leave blank for one day" />
          <Field label="Type" full value={form.leaveType} onChange={v => setForm(f => ({ ...f, leaveType: v }))} options={LEAVE_TYPES} />
          <Field label="Reason" required full type="textarea" value={form.reason} onChange={v => setForm(f => ({ ...f, reason: v }))} />
        </div>}
      </Modal>
    </Card>
  );
}

// ─── Transport and library ─────────────────────────────────────────────────────
function Services({ studentId }) {
  const [student, setStudent] = useState(null);
  const [books, setBooks] = useState([]);
  useEffect(() => {
    setStudent(null);
    studentAPI.getById(studentId).then(r => setStudent(r.data.data.student)).catch(err => { toast.error(errMsg(err)); setStudent({}); });
    libraryAPI.getIssues({ limit: 100 }).then(r => setBooks((r.data.data.issues || []).filter(i => i.borrowerId === studentId))).catch(() => {});
  }, [studentId]);
  if (!student) return <PageLoader />;
  const route = student.transport?.routeId;
  const stop = route?.stops?.find(s => s.name === student.transport.stopName);
  return <>
    <Card title="🚌 School Transport" className="mb-4">{!route ? <p style={{ color: 'var(--gray-500)', margin: 0 }}>Not using school transport.</p> : (
      <div style={{ lineHeight: 1.9 }}><strong>{route.name}</strong> {route.vehicleNumber && `· ${route.vehicleNumber}`}
        <div>Stop: {student.transport.stopName}{stop?.pickupTime && ` · pickup ${stop.pickupTime}`}{stop?.dropTime && ` · drop ${stop.dropTime}`}</div>
        {route.driverName && <div>Driver: {route.driverName} {route.driverMobile && <a href={`tel:${route.driverMobile}`}>{route.driverMobile}</a>}</div>}</div>)}</Card>
    <Card title="📖 Library Books">{!books.length ? <p style={{ color: 'var(--gray-500)', margin: 0 }}>No books taken yet.</p> : <div className="table-wrapper"><table>
      <thead><tr><th>Book</th><th>Taken</th><th>Return by</th><th>Status</th><th>Fine</th></tr></thead>
      <tbody>{books.map(b => <tr key={b._id}><td><strong>{b.bookTitle}</strong></td><td>{fmtDate(b.issueDate)}</td><td>{fmtDate(b.dueDate)}</td>
        <td><span className={`badge badge-${b.isOverdue ? 'danger' : b.status === 'issued' ? 'info' : 'success'}`}>{b.isOverdue ? 'overdue' : b.status}</span></td><td>{b.fine ? `${inr(b.fine)}${b.status !== 'issued' && b.finePaid ? ' (paid)' : ''}` : '—'}</td></tr>)}</tbody></table></div>}</Card>
  </>;
}

export const FamilyFeesPage = () => <FamilyPage title="Fees">{id => <Fees studentId={id} />}</FamilyPage>;
export const FamilyResultsPage = () => <FamilyPage title="Exams & Results">{id => <Results studentId={id} />}</FamilyPage>;
export const FamilyTimetablePage = () => <FamilyPage title="Timetable">{id => <Timetable studentId={id} />}</FamilyPage>;
export const FamilyLeavePage = () => <FamilyPage title="Leave">{id => <MyLeaves key={id} studentId={id} />}</FamilyPage>;
export const FamilyServicesPage = () => <FamilyPage title="Transport & Library">{id => <Services studentId={id} />}</FamilyPage>;

