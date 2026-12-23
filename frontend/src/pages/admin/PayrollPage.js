import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import { sessionDay } from '../../utils/session';
import toast from 'react-hot-toast';
import { teacherAPI } from '../../api';
import { Card, PageLoader, Modal, StatCard } from '../../components/common';
import { Field } from '../../components/common/forms';
import { inr, fmtDate, monthStr, todayStr, titleCase, errMsg, downloadPdf, downloadCsv } from '../../utils/helpers';

const MODES = ['bank_transfer', 'cash', 'cheque', 'upi'].map(m => ({ value: m, label: titleCase(m) }));
const ALLOW = [['hra', 'HRA'], ['da', 'DA'], ['ta', 'TA'], ['other', 'Other allowance']];
const DEDUCT = [['pf', 'Provident fund'], ['tax', 'Tax'], ['other', 'Absence / other']];
const sum = (o) => Object.values(o).reduce((s, v) => s + (Number(v) || 0), 0);

export default function PayrollPage() {
  const school = useSelector(s => s.auth.school);
  const [month, setMonth] = useState(sessionDay(school).slice(0, 7));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deductAbsence, setDeduct] = useState(false);
  const [edit, setEdit] = useState(null);
  const [pay, setPay] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => teacherAPI.getSalaryReport({ month }).then(r => setRows(r.data.data.report || []))
    .catch(err => toast.error(errMsg(err, 'Failed to load payroll'))).finally(() => setLoading(false)), [month]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, done) => {
    setSaving(true);
    try { const { data } = await fn(); toast.success(data.message || 'Saved'); done?.(data); await load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const run = () => act(() => teacherAPI.runPayroll({ month, deductAbsence }), d => {
    if (d.data.noSalary.length) toast(`No basic salary set for: ${d.data.noSalary.join(', ')}`, { icon: <Icon e="⚠️" />, duration: 8000 });
  });

  const records = rows.flatMap(r => r.records.map(rec => ({ ...rec, staff: r })));
  const paid = records.filter(r => r.status === 'paid');
  const total = (list) => list.reduce((s, r) => s + (r.netSalary || 0), 0);
  const net = edit ? edit.basicSalary + sum(edit.allowances) - sum(edit.deductions) : 0;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Payroll</h1><p>Create the month's salaries, adjust them, then mark them paid</p></div>
        <div className="row-actions" style={{ alignItems: 'center' }}>
          <input className="form-input" style={{ width: 170 }} type="month" aria-label="Month" max={monthStr()} value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
          <label className="edit-only" style={{ fontSize: '0.95rem', display: 'flex', gap: 6 }}><input type="checkbox" checked={deductAbsence} onChange={e => setDeduct(e.target.checked)} /> Deduct for absence</label>
          <button className="edit-only btn btn-primary" onClick={run} disabled={saving}>Create Salaries</button>
        </div>
      </div>
      <div className="grid-3 mb-4">
        <StatCard icon="💼" label="Total net pay" value={inr(total(records))} />
        <StatCard icon="✅" label={`Paid (${paid.length})`} value={inr(total(paid))} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="⏳" label={`To pay (${records.length - paid.length})`} value={inr(total(records) - total(paid))} color="var(--danger)" bg="var(--danger-bg)" />
      </div>
      {loading ? <PageLoader /> : (
        <Card title={`Salaries for ${month}`} action={<button className="btn btn-ghost btn-sm" disabled={!records.length} onClick={() => downloadCsv(`payroll-${month}.csv`, [
          ['Employee ID', 'Name', 'Basic', 'Allowances', 'Deductions', 'Net', 'Status', 'Paid On', 'Mode'],
          ...records.map(r => [r.staff.employeeId, r.staff.name, r.basicSalary, sum(r.allowances || {}), sum(r.deductions || {}), r.netSalary, r.status, r.paidDate ? fmtDate(r.paidDate) : '', r.paidDate ? titleCase(r.paymentMode) : ''])])}><Icon e="⬇" size={16} /> CSV</button>}>
          <div className="table-wrapper"><table>
            <thead><tr><th>Staff</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net pay</th><th>Status</th><th /></tr></thead>
            <tbody>{rows.map(s => {
              const r = s.records[0];
              return (
                <tr key={s.teacherId}>
                  <td><strong>{s.name}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{s.employeeId} · {titleCase(s.designation)}</div></td>
                  {!r ? <td colSpan={6} style={{ color: 'var(--gray-500)' }}>{s.basicSalary > 0 ? 'Not created yet' : 'No basic salary set. Add it on the Teachers page.'}</td> : <>
                    <td>{inr(r.basicSalary)}</td><td>{inr(sum(r.allowances || {}))}</td>
                    <td>{inr(sum(r.deductions || {}))}{r.absentDays > 0 && <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{r.absentDays} days absent</div>}</td>
                    <td><strong>{inr(r.netSalary)}</strong></td>
                    <td><span className={`badge badge-${r.status === 'paid' ? 'success' : 'warning'}`}>{r.status}</span>{r.paidDate && <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{fmtDate(r.paidDate)}</div>}</td>
                    <td><div className="row-actions">
                      {r.status !== 'paid' && <>
                        <button className="edit-only btn btn-primary btn-sm" onClick={() => setPay({ id: s.teacherId, recId: r._id, name: s.name, amount: r.netSalary, paymentMode: 'bank_transfer', paidDate: todayStr() })}>Pay</button>
                        <button className="edit-only btn btn-ghost btn-sm" onClick={() => setEdit({ id: s.teacherId, recId: r._id, name: s.name, basicSalary: r.basicSalary, allowances: { hra: 0, da: 0, ta: 0, other: 0, ...r.allowances }, deductions: { pf: 0, tax: 0, other: 0, ...r.deductions }, remarks: r.remarks || '' })}>Edit</button>
                        <button className="edit-only btn btn-ghost btn-sm" onClick={() => window.confirm(`Delete the salary of ${s.name} for ${month}?`) && act(() => teacherAPI.deleteSalary(s.teacherId, r._id))}>Delete</button>
                      </>}
                      <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(teacherAPI.getPayslip(s.teacherId, r._id), `payslip-${s.employeeId}-${month}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Payslip</button>
                    </div></td>
                  </>}
                </tr>
              );
            })}</tbody>
          </table></div>
        </Card>
      )}

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={`Salary of ${edit?.name}`} footer={<>
        <strong style={{ marginRight: 'auto' }}>Net pay: {inr(net)}</strong>
        <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={saving || net < 0} onClick={() => act(() => teacherAPI.updateSalary(edit.id, edit.recId, edit), () => setEdit(null))}>Save</button></>}>
        {edit && <>
          <p style={{ marginTop: 0 }}>Basic: <strong>{inr(edit.basicSalary)}</strong></p>
          <div className="form-grid">
            {ALLOW.map(([k, l]) => <Field key={k} label={`${l} (+)`} type="number" min="0" value={edit.allowances[k]} onChange={v => setEdit(e => ({ ...e, allowances: { ...e.allowances, [k]: v } }))} />)}
            {DEDUCT.map(([k, l]) => <Field key={k} label={`${l} (−)`} type="number" min="0" value={edit.deductions[k]} onChange={v => setEdit(e => ({ ...e, deductions: { ...e.deductions, [k]: v } }))} />)}
          </div>
        </>}
      </Modal>
      <Modal isOpen={!!pay} onClose={() => setPay(null)} title={`Pay ${pay?.name}`} footer={<>
        <button className="btn btn-ghost" onClick={() => setPay(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={saving} onClick={() => act(() => teacherAPI.paySalary(pay.id, pay.recId, { paymentMode: pay.paymentMode, paidDate: pay.paidDate }), () => setPay(null))}>Mark as Paid</button></>}>
        {pay && <>
          <div className="note note-info">This records {inr(pay.amount)} as paid and adds it to Accounting. It does not transfer money.</div>
          <div className="form-grid">
            <Field label="Paid by" value={pay.paymentMode} onChange={v => setPay(p => ({ ...p, paymentMode: v }))} options={MODES} />
            <Field label="Date" type="date" value={pay.paidDate} onChange={v => setPay(p => ({ ...p, paidDate: v }))} />
          </div>
        </>}
      </Modal>
    </div>
  );
}
