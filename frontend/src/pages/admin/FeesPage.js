import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { sessionDates } from '../../utils/session';
import toast from 'react-hot-toast';
import { feesAPI, classAPI } from '../../api';
import { Card, PageLoader, SearchInput, Pagination, Modal, Tabs } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import OnlinePayments from './OnlinePayments';
import { inr, fmtDate, fmtDateTime, todayStr, titleCase, errMsg, downloadCsv, downloadPdf } from '../../utils/helpers';

const FEE_TYPES = ['tuition_fee', 'admission_fee', 'exam_fee', 'sports_fee', 'library_fee', 'lab_fee', 'transport_fee', 'hostel_fee', 'computer_fee', 'activity_fee', 'other'];
const TIMES = { one_time: 1, yearly: 1, quarterly: 4, monthly: 12 };
const FREQUENCY = [{ value: 'yearly', label: 'Yearly' }, { value: 'monthly', label: 'Monthly (12 times)' }, { value: 'quarterly', label: 'Quarterly (4 times)' }, { value: 'one_time', label: 'One time' }];
const STATUS_COLOR = { pending: 'info', partial: 'warning', overdue: 'danger', paid: 'success', waived: 'gray' };
const newItem = () => ({ feeType: 'tuition_fee', label: 'Tuition Fee', amount: '', frequency: 'monthly' });
const TABS = [
  { key: 'pending', label: '💰 Unpaid Fees' }, { key: 'defaulters', label: '⚠️ Defaulters' },
  { key: 'online', label: '📱 Online Payments' }, { key: 'daybook', label: '📒 Day Book' }, { key: 'structures', label: '📋 Fee Structures' }
];

const Empty = ({ cols, children }) => <tr><td colSpan={cols} style={{ textAlign: 'center', color: 'var(--gray-500)', padding: 32 }}>{children}</td></tr>;

export default function FeesPage() {
  const { school, user } = useSelector(s => s.auth);
  const isAdmin = user?.role === 'school_admin';
  const year = school?.currentAcademicYear;
  const navigate = useNavigate();
  const [tab, setTab] = useState('pending');
  const [classes, setClasses] = useState([]);
  const [structures, setStructures] = useState([]);
  const [filters, setFilters] = useState({ search: '', classId: '', status: '', page: 1 });
  const [pending, setPending] = useState({ fees: [], pagination: {} });
  const [defaulters, setDefaulters] = useState({ defaulters: [] });
  const [chosen, setChosen] = useState([]);
  const [range, setRange] = useState(school?.oldSession ? sessionDates(school) : { from: todayStr(), to: todayStr() });
  const [dayBook, setDayBook] = useState({ receipts: [], byMode: {} });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [structForm, setStructForm] = useState(null);
  const [assign, setAssign] = useState(null);

  const loadStructures = useCallback(() =>
    feesAPI.getStructures({ academicYear: year }).then(r => setStructures(r.data.data.structures || [])), [year]);

  const load = useCallback(async () => {
    if (!year) return;
    try {
      if (tab === 'pending') {
        const params = Object.fromEntries(Object.entries({ ...filters, limit: 25 }).filter(([, v]) => v));
        setPending((await feesAPI.getPendingFees(params)).data.data);
      } else if (tab === 'defaulters') {
        setDefaulters((await feesAPI.getDefaulters({ classId: filters.classId || undefined })).data.data);
        setChosen([]);
      } else if (tab === 'daybook') setDayBook((await feesAPI.getDayBook(range)).data.data);
      else if (tab === 'structures') await loadStructures(); // the online tab loads itself
    } catch (err) { toast.error(errMsg(err, 'Failed to load fees')); }
    finally { setLoading(false); }
  }, [tab, filters, range, year, loadStructures]);

  useEffect(() => { const t = setTimeout(load, filters.search ? 300 : 0); return () => clearTimeout(t); }, [load, filters.search]);
  useEffect(() => {
    if (!year) return;
    classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || [])).catch(() => {});
    loadStructures().catch(() => {});
  }, [year, loadStructures]);

  const setFilter = (k, v) => setFilters(f => ({ ...f, [k]: v, page: 1 }));
  const setItem = (i, k, v) => setStructForm(f => ({ ...f, feeItems: f.feeItems.map((it, j) => (j !== i ? it : {
    ...it, [k]: v, ...(k === 'feeType' && (!it.label || it.label === titleCase(it.feeType)) && { label: titleCase(v) })
  })) }));
  const structTotal = (items) => items.reduce((s, i) => s + (Number(i.amount) || 0) * TIMES[i.frequency], 0);
  const classOptions = [{ value: '', label: 'All classes' }, ...classes.map(c => ({ value: c._id, label: c.name }))];

  const saveStructure = async () => {
    setSaving(true);
    try {
      const feeItems = structForm.feeItems.map(i => ({ ...i, amount: Number(i.amount) }));
      if (structForm._id) {
        // Amounts are sent only when changed: the server refuses them once the fee is assigned
        const same = JSON.stringify(feeItems) === structForm.before;
        await feesAPI.updateStructure(structForm._id, { name: structForm.name, ...(!same && { feeItems }) });
        toast.success('Fee structure updated'); setStructForm(null); loadStructures();
        return;
      }
      await feesAPI.createStructure({
        ...structForm, academicYear: year, applicableTo: structForm.classId ? 'class' : 'all',
        feeItems
      });
      toast.success('Fee structure created. Now assign it to a class.');
      setStructForm(null); setTab('structures'); loadStructures();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };

  const saveAssign = async () => {
    if (!assign.feeStructureId) return toast.error('Select a fee structure');
    if (assign.mode === 'student' ? !assign.student : !assign.classId) return toast.error(assign.mode === 'student' ? 'Select a student' : 'Select a class');
    setSaving(true);
    try {
      const { data } = await feesAPI.assignToStudent({
        feeStructureId: assign.feeStructureId, discount: Number(assign.discount) || 0, discountReason: assign.discountReason, dueDate: assign.dueDate,
        ...(assign.mode === 'student' ? { studentId: assign.student._id } : { classId: assign.classId, section: assign.section })
      });
      toast.success(data.message);
      setAssign(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };

  const toggleStructure = async (s) => {
    try { await feesAPI.updateStructure(s._id, { isActive: !s.isActive }); loadStructures(); } catch (err) { toast.error(errMsg(err)); }
  };
  const deleteStructure = async (s) => {
    if (!window.confirm(`Delete "${s.name}"?`)) return;
    try { await feesAPI.deleteStructure(s._id); loadStructures(); } catch (err) { toast.error(errMsg(err)); }
  };
  const remind = async () => {
    setSaving(true);
    try { toast.success((await feesAPI.sendReminders(chosen)).data.message); setChosen([]); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const openAssign = (feeStructureId = '') => {
    const s = structures.find(x => x._id === feeStructureId);
    setAssign({ mode: 'class', student: null, classId: s?.classId?._id || '', section: '', feeStructureId, discount: '', discountReason: '', dueDate: '' });
  };

  const list = defaulters.defaulters;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Fee Management</h1><p>Session {year}</p></div>
        <div className="row-actions">
          <button className="edit-only btn btn-outline" onClick={() => setStructForm({ name: '', classId: '', feeItems: [newItem()] })}>+ Fee Structure</button>
          <button className="edit-only btn btn-outline" onClick={() => openAssign()}>+ Assign Fee</button>
          <button className="btn btn-primary" onClick={() => navigate('/admin/fees/collect')}><Icon e="💰" size={16} /> Collect Fee</button>
        </div>
      </div>
      <div className="mb-4"><Tabs tabs={TABS} activeTab={tab} onTab={t => { setLoading(true); setTab(t); }} /></div>

      {['pending', 'defaulters'].includes(tab) && (
        <div className="card mb-4"><div className="filter-bar">
          {tab === 'pending' && <SearchInput value={filters.search} onChange={v => setFilter('search', v)} placeholder="Student name or admission no..." />}
          <select className="form-select" style={{ width: 170 }} aria-label="Class" value={filters.classId} onChange={e => setFilter('classId', e.target.value)}>
            {classOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {tab === 'pending' && <select className="form-select" style={{ width: 150 }} aria-label="Status" value={filters.status} onChange={e => setFilter('status', e.target.value)}>
            <option value="">All unpaid</option><option value="overdue">Overdue</option><option value="partial">Part paid</option><option value="pending">Not due yet</option>
          </select>}
        </div></div>
      )}

      {loading ? <PageLoader /> : tab === 'online' ? <OnlinePayments /> : tab === 'pending' ? (
        <Card title={`${pending.pagination.total || 0} unpaid fees · ${inr(pending.totalDueAmount)}`}>
          <div className="table-wrapper"><table>
            <thead><tr><th>Student</th><th>Class</th><th>Fee</th><th>Total</th><th>Paid</th><th>Due</th><th>Due date</th><th>Status</th><th /></tr></thead>
            <tbody>
              {pending.fees.map(f => (
                <tr key={f._id}>
                  <td><strong>{f.studentName}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{f.admissionNumber}</div></td>
                  <td>{f.className} {f.section}</td><td>{f.feeLabel || titleCase(f.feeType)}</td>
                  <td>{inr(f.totalAmount)}</td><td>{inr(f.paidAmount)}</td><td><strong style={{ color: 'var(--danger)' }}>{inr(f.dueAmount)}</strong></td>
                  <td>{fmtDate(f.dueDate)}</td><td><span className={`badge badge-${STATUS_COLOR[f.status]}`}>{f.status}</span></td>
                  <td><button className="btn btn-primary btn-sm" onClick={() => navigate(`/admin/fees/collect/${f.studentId}`)}>Collect</button></td>
                </tr>
              ))}
              {!pending.fees.length && <Empty cols={9}>No unpaid fees found.</Empty>}
            </tbody>
          </table></div>
          <Pagination page={filters.page} pages={pending.pagination.pages} onPage={p => setFilters(f => ({ ...f, page: p }))} />
        </Card>
      ) : tab === 'defaulters' ? (
        <Card title={`${list.length} students overdue · ${inr(defaulters.totalDue)}`} action={
          <div className="row-actions">
            <button className="btn btn-ghost btn-sm" disabled={!list.length} onClick={() => downloadCsv(`defaulters-${todayStr()}.csv`, [
              ['Student', 'Admission No', 'Class', 'Parent', 'Mobile', 'Fees', 'Oldest Due', 'Amount'],
              ...list.map(d => [d.studentName, d.admissionNumber, `${d.className || ''} ${d.section || ''}`.trim(), d.guardianName, d.guardianMobile, d.records, fmtDate(d.oldestDue), d.dueAmount])
            ])}><Icon e="⬇" size={16} /> CSV</button>
            <button className="btn btn-primary btn-sm" disabled={!chosen.length || saving} onClick={remind}><Icon e="🔔" size={16} /> Remind {chosen.length || ''} parents</button>
          </div>}>
          <div className="table-wrapper"><table>
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all" checked={!!list.length && chosen.length === list.length} onChange={e => setChosen(e.target.checked ? list.map(d => d._id) : [])} /></th>
              <th>Student</th><th>Class</th><th>Parent</th><th>Fees</th><th>Oldest due</th><th>Overdue</th><th /></tr></thead>
            <tbody>
              {list.map(d => (
                <tr key={d._id}>
                  <td><input type="checkbox" aria-label={`Select ${d.studentName}`} checked={chosen.includes(d._id)} onChange={e => setChosen(c => (e.target.checked ? [...c, d._id] : c.filter(x => x !== d._id)))} /></td>
                  <td><strong>{d.studentName}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{d.admissionNumber}{d.studentStatus !== 'active' && ` · ${d.studentStatus}`}</div></td>
                  <td>{d.className} {d.section}</td>
                  <td>{d.guardianName}{d.guardianMobile && <div><a href={`tel:${d.guardianMobile}`} style={{ fontSize: '0.92rem' }}>{d.guardianMobile}</a></div>}</td>
                  <td>{d.records}</td><td>{fmtDate(d.oldestDue)}</td><td><strong style={{ color: 'var(--danger)' }}>{inr(d.dueAmount)}</strong></td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => navigate(`/admin/fees/collect/${d._id}`)}>Collect</button></td>
                </tr>
              ))}
              {!list.length && <Empty cols={8}>No overdue fees.</Empty>}
            </tbody>
          </table></div>
        </Card>
      ) : tab === 'daybook' ? <>
        <div className="card mb-4"><div className="filter-bar">
          <Field label="From" type="date" value={range.from} max={range.to} onChange={v => v && setRange(r => ({ ...r, from: v }))} />
          <Field label="To" type="date" value={range.to} min={range.from} onChange={v => v && setRange(r => ({ ...r, to: v }))} />
        </div></div>
        <Card title={`Collected ${inr(dayBook.total)} in ${dayBook.count || 0} receipts`} action={
          <button className="btn btn-ghost btn-sm" disabled={!dayBook.receipts.length} onClick={() => downloadCsv(`day-book-${range.from}-to-${range.to}.csv`, [
            ['Receipt', 'Date', 'Student', 'Admission No', 'Class', 'For', 'Mode', 'Reference', 'Amount', 'Status'],
            ...dayBook.receipts.map(r => [r.receiptNumber, fmtDateTime(r.paymentDate), r.studentName, r.admissionNumber, `${r.className || ''} ${r.section || ''}`.trim(), r.labels.join('; '), titleCase(r.paymentMode), r.transactionId, r.amount, r.isCancelled ? 'Cancelled' : 'Valid'])
          ])}><Icon e="⬇" size={16} /> CSV</button>}>
          <div className="row-actions mb-4">{Object.entries(dayBook.byMode).map(([m, a]) => <span key={m} className="badge badge-primary">{titleCase(m)}: {inr(a)}</span>)}</div>
          <div className="table-wrapper"><table>
            <thead><tr><th>Receipt</th><th>Date</th><th>Student</th><th>For</th><th>Mode</th><th>Amount</th><th /></tr></thead>
            <tbody>
              {dayBook.receipts.map(r => (
                <tr key={r.receiptNumber} style={r.isCancelled ? { opacity: 0.6, textDecoration: 'line-through' } : undefined}>
                  <td><strong>{r.receiptNumber}</strong></td><td>{fmtDateTime(r.paymentDate)}</td>
                  <td>{r.studentName}<div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{r.className} {r.section}</div></td>
                  <td style={{ fontSize: '0.92rem' }}>{r.labels.join(', ')}</td><td>{titleCase(r.paymentMode)}</td><td><strong>{inr(r.amount)}</strong></td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(feesAPI.getReceipt(r.receiptNumber), `${r.receiptNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> PDF</button></td>
                </tr>
              ))}
              {!dayBook.receipts.length && <Empty cols={7}>No fees collected in these dates.</Empty>}
            </tbody>
          </table></div>
        </Card>
      </> : (
        <Card title={`Fee Structures (${structures.length})`}>
          <div className="table-wrapper"><table>
            <thead><tr><th>Name</th><th>For</th><th>Fee items</th><th>Total for the year</th><th>Status</th><th /></tr></thead>
            <tbody>
              {structures.map(s => (
                <tr key={s._id}>
                  <td><strong>{s.name}</strong></td><td>{s.classId?.name || 'All classes'}</td>
                  <td>{s.feeItems?.map(i => <div key={i._id} style={{ fontSize: '0.92rem', color: 'var(--gray-500)' }}>{i.label}: {inr(i.amount)} {titleCase(i.frequency).toLowerCase()}</div>)}</td>
                  <td><strong>{inr(structTotal(s.feeItems || []))}</strong></td>
                  <td><span className={`badge badge-${s.isActive ? 'success' : 'gray'}`}>{s.isActive ? 'Active' : 'Inactive'}</span></td>
                  <td><div className="row-actions">
                    {s.isActive && <button className="edit-only btn btn-primary btn-sm" onClick={() => openAssign(s._id)}>Assign</button>}
                    <button className="edit-only btn btn-ghost btn-sm" onClick={() => setStructForm({ _id: s._id, name: s.name, classId: s.classId?._id || '', feeItems: s.feeItems.map(i => ({ ...i })), before: JSON.stringify(s.feeItems) })}>Edit</button>
                    <button className="edit-only btn btn-ghost btn-sm" onClick={() => toggleStructure(s)}>{s.isActive ? 'Deactivate' : 'Activate'}</button>
                    {isAdmin && <button className="edit-only btn btn-ghost btn-sm" onClick={() => deleteStructure(s)}>Delete</button>}
                  </div></td>
                </tr>
              ))}
              {!structures.length && <Empty cols={6}>No fee structures for {year}. Create one, then assign it to a class.</Empty>}
            </tbody>
          </table></div>
        </Card>
      )}

      <Modal isOpen={!!structForm} onClose={() => setStructForm(null)} title={structForm?._id ? 'Edit Fee Structure' : 'Create Fee Structure'} size="modal-lg" footer={<>
        <button className="btn btn-ghost" onClick={() => setStructForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={saveStructure} disabled={saving}>{saving ? 'Saving...' : structForm?._id ? 'Save' : 'Create'}</button></>}>
        {structForm && <>
          <div className="form-grid">
            <Field label="Name" required value={structForm.name} onChange={v => setStructForm(f => ({ ...f, name: v }))} placeholder={`Class 5 fees ${year}`} />
            <Field label="For" disabled={!!structForm._id} value={structForm.classId} onChange={v => setStructForm(f => ({ ...f, classId: v }))} options={classOptions} />
          </div>
          {structForm.feeItems.map((it, i) => (
            <div key={i} style={{ border: '1px solid var(--gray-200)', borderRadius: 8, padding: '12px 12px 0', marginBottom: 10 }}>
              <div className="form-grid">
                <Field label="Type" value={it.feeType} onChange={v => setItem(i, 'feeType', v)} options={FEE_TYPES.map(t => ({ value: t, label: titleCase(t) }))} />
                <Field label="Label" value={it.label} onChange={v => setItem(i, 'label', v)} />
                <Field label="Amount each time (₹)" type="number" min="1" value={it.amount} onChange={v => setItem(i, 'amount', v)} />
                <Field label="How often" value={it.frequency} onChange={v => setItem(i, 'frequency', v)} options={FREQUENCY} />
              </div>
              {structForm.feeItems.length > 1 && <button type="button" className="btn btn-ghost btn-sm mb-4" onClick={() => setStructForm(f => ({ ...f, feeItems: f.feeItems.filter((_, j) => j !== i) }))}>Remove item</button>}
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStructForm(f => ({ ...f, feeItems: [...f.feeItems, { feeType: 'other', label: '', amount: '', frequency: 'yearly' }] }))}>+ Add item</button>
            <strong>Total for the year: {inr(structTotal(structForm.feeItems))}</strong>
          </div>
        </>}
      </Modal>

      <Modal isOpen={!!assign} onClose={() => setAssign(null)} title="Assign Fee" footer={<>
        <button className="btn btn-ghost" onClick={() => setAssign(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={saveAssign} disabled={saving}>{saving ? 'Assigning...' : 'Assign'}</button></>}>
        {assign && <>
          <div className="seg mb-4">
            {[['class', 'Whole class'], ['student', 'One student']].map(([k, l]) => <button key={k} type="button" className={assign.mode === k ? 'on' : ''} onClick={() => setAssign(a => ({ ...a, mode: k }))}>{l}</button>)}
          </div>
          <div className="form-grid">
            <Field label="Fee structure" required full value={assign.feeStructureId} onChange={v => setAssign(a => ({ ...a, feeStructureId: v }))}
              options={[{ value: '', label: 'Select' }, ...structures.filter(s => s.isActive).map(s => ({ value: s._id, label: `${s.name} (${s.classId?.name || 'All classes'}, ${inr(structTotal(s.feeItems))})` }))]} />
            {assign.mode === 'student' ? <StudentPicker value={assign.student} onChange={s => setAssign(a => ({ ...a, student: s }))} /> : <>
              <Field label="Class" required value={assign.classId} onChange={v => setAssign(a => ({ ...a, classId: v, section: '' }))} options={[{ value: '', label: 'Select' }, ...classOptions.slice(1)]} />
              <Field label="Section" value={assign.section} onChange={v => setAssign(a => ({ ...a, section: v }))} options={[{ value: '', label: 'All sections' }, ...(classes.find(c => c._id === assign.classId)?.sections || [])]} />
            </>}
            <Field label="Concession per student (₹)" type="number" min="0" value={assign.discount} onChange={v => setAssign(a => ({ ...a, discount: v }))} />
            <Field label="Reason for concession" value={assign.discountReason} onChange={v => setAssign(a => ({ ...a, discountReason: v }))} />
            <Field label="Due date" full type="date" value={assign.dueDate} onChange={v => setAssign(a => ({ ...a, dueDate: v }))}
              hint={`For yearly and one-time items. Monthly and quarterly items fall due on day ${school?.feeSettings?.dueDay || 10} of the month.`} />
          </div>
          <div className="note note-info">Students who already have this fee are skipped. Students who joined mid-session are not charged for earlier months.</div>
        </>}
      </Modal>
    </div>
  );
}
