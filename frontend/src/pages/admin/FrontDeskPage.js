import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { frontDeskAPI } from '../../api';
import { Card, PageLoader, Modal, Pagination, SearchInput, Tabs } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { fmtDateTime, titleCase, todayStr, errMsg, downloadPdf } from '../../utils/helpers';

const PURPOSES = ['meeting', 'admission', 'fees', 'delivery', 'vendor', 'interview', 'other'].map(p => ({ value: p, label: titleCase(p) }));
const VISITOR = { name: '', mobile: '', purpose: 'meeting', toMeet: '', people: 1, vehicleNumber: '', remarks: '' };
const PASS = { reason: '', pickupName: '', pickupRelation: '', pickupMobile: '' };
const COLOR = { waiting: 'warning', left: 'success', cancelled: 'gray' };

export default function FrontDeskPage() {
  const isAdmin = useSelector(s => s.auth.user?.role) === 'school_admin';
  const [tab, setTab] = useState('visitors');
  const [filters, setFilters] = useState({ date: todayStr(), inside: false, search: '', page: 1 });
  const [data, setData] = useState(null);
  const [visitor, setVisitor] = useState(null);
  const [pass, setPass] = useState(null);
  const [student, setStudent] = useState(null);
  const [verify, setVerify] = useState(null);
  const [otp, setOtp] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    const range = filters.date ? { from: filters.date, to: filters.date } : {};
    const params = { ...range, page: filters.page, limit: 25, ...(filters.search && { search: filters.search }) };
    return (tab === 'visitors' ? frontDeskAPI.getVisitors({ ...params, ...(filters.inside && { inside: 'true' }) }) : frontDeskAPI.getPasses(params))
      .then(r => setData({ tab, ...r.data.data })).catch(err => { toast.error(errMsg(err)); setData({ tab, visitors: [], passes: [], pagination: {} }); });
  }, [tab, filters]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const act = async (fn, after) => {
    setSaving(true);
    try { const { data: r } = await fn(); (r.data?.otpSent === false ? toast : toast.success)(r.message, r.data?.otpSent === false ? { icon: <Icon e="⚠️" />, duration: 7000 } : undefined); after?.(r.data); load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const saveVisitor = () => (!visitor.name.trim() || !visitor.mobile.trim() ? toast.error('Name and mobile are required')
    : act(() => frontDeskAPI.addVisitor(visitor), () => setVisitor(null)));
  const savePass = () => (!student || !pass.reason.trim() || !pass.pickupName.trim() ? toast.error('Student, reason and pickup person are required')
    : act(() => frontDeskAPI.addPass({ ...pass, studentId: student._id }), d => { setPass(null); setOtp(''); setVerify(d.pass); }));
  const approve = () => {
    const reason = window.prompt('How did the parent confirm? For example: phone call to the father');
    if (reason?.trim()) act(() => frontDeskAPI.approvePass(verify._id, reason), () => setVerify(null));
  };
  const setV = (k) => (v) => setVisitor(f => ({ ...f, [k]: v }));
  const setP = (k) => (v) => setPass(f => ({ ...f, [k]: v }));
  const ready = data?.tab === tab;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Front Desk</h1><p>Visitors and students leaving early</p></div>
        <div className="row-actions">
          <button className="btn btn-outline" onClick={() => { setStudent(null); setPass(PASS); }}>+ Gate Pass</button>
          <button className="btn btn-primary" onClick={() => setVisitor(VISITOR)}>+ Visitor</button>
        </div>
      </div>
      <Tabs tabs={[{ key: 'visitors', label: '🧍 Visitors' }, { key: 'passes', label: '🚪 Gate Passes' }]} activeTab={tab} onTab={t => { setTab(t); setFilters(f => ({ ...f, inside: false, search: '', page: 1 })); }} />
      <div className="card mb-4"><div className="filter-bar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchInput value={filters.search} onChange={v => setFilters(f => ({ ...f, search: v, page: 1 }))} placeholder="Name, mobile or pass no..." />
        <input type="date" className="form-input" style={{ width: 160 }} aria-label="Date" value={filters.date} disabled={filters.inside} onChange={e => setFilters(f => ({ ...f, date: e.target.value, page: 1 }))} />
        {tab === 'visitors' && <label style={{ fontSize: '0.97rem', display: 'flex', gap: 6 }}><input type="checkbox" checked={filters.inside} onChange={e => setFilters(f => ({ ...f, inside: e.target.checked, page: 1 }))} /> <span>Still inside</span>{ready && ` (${data.inside || 0})`}</label>}
      </div></div>

      {!ready ? <PageLoader /> : <Card><div className="table-wrapper">
        {tab === 'visitors' ? <table>
          <thead><tr><th>Pass</th><th>Visitor</th><th>Purpose</th><th>In</th><th>Out</th><th /></tr></thead>
          <tbody>{data.visitors.map(v => <tr key={v._id}>
            <td>{v.passNumber}</td>
            <td><strong>{v.name}</strong>{v.people > 1 && ` +${v.people - 1}`}<div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{v.mobile}{v.vehicleNumber && ` · ${v.vehicleNumber}`}</div></td>
            <td>{titleCase(v.purpose)}<div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{v.toMeet}</div></td>
            <td>{fmtDateTime(v.checkIn)}</td><td>{v.checkOut ? fmtDateTime(v.checkOut) : <span className="badge badge-warning">Inside</span>}</td>
            <td>{!v.checkOut && <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => act(() => frontDeskAPI.checkOut(v._id))}>Check Out</button>}</td></tr>)}
          {!data.visitors.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--gray-500)' }}>No visitors.</td></tr>}</tbody>
        </table> : <table>
          <thead><tr><th>Pass</th><th>Student</th><th>Picked up by</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>{data.passes.map(p => <tr key={p._id}>
            <td>{p.passNumber}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{fmtDateTime(p.createdAt)}</div></td>
            <td><strong>{p.studentName}</strong><div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{p.admissionNumber} · {p.className}</div></td>
            <td>{p.pickupName}<div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{p.pickupRelation}</div></td><td>{p.reason}</td>
            <td><span className={`badge badge-${COLOR[p.status]}`}>{titleCase(p.status)}</span>{p.verifiedBy && <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }} title={p.overrideReason}>{p.verifiedBy === 'otp' ? 'Parent OTP' : 'Admin approved'}</div>}</td>
            <td><div className="row-actions">
              {p.status === 'waiting' && <><button className="btn btn-primary btn-sm" onClick={() => { setOtp(''); setVerify(p); }}>Enter OTP</button>
                <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => window.confirm('Cancel this gate pass?') && act(() => frontDeskAPI.cancelPass(p._id))}>Cancel</button></>}
              {p.status === 'left' && <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(frontDeskAPI.getPassPdf(p._id), `${p.passNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Print</button>}
            </div></td></tr>)}
          {!data.passes.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--gray-500)' }}>No gate passes.</td></tr>}</tbody>
        </table>}</div>
        <Pagination page={filters.page} pages={data.pagination.pages} onPage={p => setFilters(f => ({ ...f, page: p }))} />
      </Card>}

      <Modal isOpen={!!visitor} onClose={() => setVisitor(null)} title="New Visitor" footer={<><button className="btn btn-ghost" onClick={() => setVisitor(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={saveVisitor}>Check In</button></>}>
        {visitor && <div className="form-grid">
          <Field label="Name" required value={visitor.name} onChange={setV('name')} />
          <Field label="Mobile" required type="tel" maxLength={10} value={visitor.mobile} onChange={setV('mobile')} />
          <Field label="Purpose" value={visitor.purpose} onChange={setV('purpose')} options={PURPOSES} />
          <Field label="To meet" value={visitor.toMeet} onChange={setV('toMeet')} placeholder="Principal, teacher..." />
          <Field label="Number of people" type="number" min={1} max={50} value={visitor.people} onChange={setV('people')} />
          <Field label="Vehicle number" value={visitor.vehicleNumber} onChange={setV('vehicleNumber')} />
          <Field label="Remarks" full value={visitor.remarks} onChange={setV('remarks')} />
        </div>}
      </Modal>

      <Modal isOpen={!!pass} onClose={() => setPass(null)} title="New Gate Pass" footer={<><button className="btn btn-ghost" onClick={() => setPass(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={savePass}>{saving ? 'Sending...' : 'Send OTP to Parent'}</button></>}>
        {pass && <div className="form-grid">
          <StudentPicker value={student} onChange={setStudent} />
          <Field label="Reason" required full value={pass.reason} onChange={setP('reason')} placeholder="Doctor visit, family function..." />
          <Field label="Picked up by" required value={pass.pickupName} onChange={setP('pickupName')} />
          <Field label="Relation" value={pass.pickupRelation} onChange={setP('pickupRelation')} placeholder="Father, uncle..." />
          <Field label="Mobile" type="tel" maxLength={10} value={pass.pickupMobile} onChange={setP('pickupMobile')} />
        </div>}
      </Modal>

      <Modal isOpen={!!verify} onClose={() => setVerify(null)} title={`Gate Pass ${verify?.passNumber}`} footer={<>
        {isAdmin && <button className="btn btn-ghost" disabled={saving} onClick={approve}>Approve without OTP</button>}
        <button className="btn btn-ghost" disabled={saving} onClick={() => act(() => frontDeskAPI.resendOtp(verify._id))}>Send Again</button>
        <button className="btn btn-primary" disabled={saving || otp.length !== 6} onClick={() => act(() => frontDeskAPI.verifyOtp(verify._id, otp), () => setVerify(null))}>Verify</button></>}>
        {verify && <>
          <p><strong>{verify.studentName}</strong> · {verify.className}<br /><span>Picked up by</span> <strong>{verify.pickupName}</strong></p>
          <Field label="OTP from the parent" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={v => setOtp(v.replace(/\D/g, ''))} hint="The parent sees it under Notifications in their login. It works for 10 minutes." />
        </>}
      </Modal>
    </div>
  );
}
