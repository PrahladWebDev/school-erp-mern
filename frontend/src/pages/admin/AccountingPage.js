import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import { sessionDay } from '../../utils/session';
import toast from 'react-hot-toast';
import { accountingAPI } from '../../api';
import { Card, PageLoader, StatCard, Modal, Pagination } from '../../components/common';
import { Field } from '../../components/common/forms';
import { inr, fmtDate, todayStr, monthStr, dateInput, titleCase, errMsg, downloadCsv } from '../../utils/helpers';

const CATEGORIES = ['utilities', 'electricity', 'water', 'rent', 'maintenance', 'stationery', 'equipment', 'sports', 'transport', 'events', 'salary', 'other'].map(c => ({ value: c, label: titleCase(c) }));
const MODES = ['cash', 'bank_transfer', 'cheque', 'upi'].map(m => ({ value: m, label: titleCase(m) }));

export default function AccountingPage() {
  const school = useSelector(s => s.auth.school);
  const [month, setMonth] = useState(sessionDay(school).slice(0, 7));
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState({});
  const [data, setData] = useState({ expenses: [], pagination: {} });
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = month ? { month } : {};
      const [s, e] = await Promise.all([accountingAPI.getSummary(params), accountingAPI.getExpenses({ ...params, page, limit: 25 })]);
      setSummary(s.data.data); setData(e.data.data);
    } catch (err) { toast.error(errMsg(err, 'Failed to load accounts')); }
    finally { setLoading(false); }
  }, [month, page]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form.description.trim() || !(Number(form.amount) > 0)) return toast.error('Description and amount are required');
    setSaving(true);
    const { _id, ...body } = form;
    body.title = body.description;
    body.amount = Number(body.amount);
    try {
      if (_id) await accountingAPI.updateExpense(_id, body); else await accountingAPI.createExpense(body);
      toast.success('Expense saved'); setForm(null); load();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.description || e.title}" (${inr(e.amount)})?`)) return;
    try { await accountingAPI.deleteExpense(e._id); load(); } catch (err) { toast.error(errMsg(err)); }
  };

  if (loading) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Accounting</h1><p>Income is fees received. Paid salaries are added by Payroll.</p></div>
        <div className="row-actions">
          <input className="form-input" style={{ width: 170 }} type="month" aria-label="Month" value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} />
          {month && <button className="btn btn-ghost" onClick={() => { setMonth(''); setPage(1); }}>{school?.oldSession ? 'Whole session' : 'All time'}</button>}
          <button className="edit-only btn btn-primary" onClick={() => setForm({ category: 'utilities', description: '', amount: '', date: todayStr(), paymentMode: 'cash', paidTo: '', billNumber: '' })}>+ Record Expense</button>
        </div>
      </div>
      <div className="grid-4 mb-5">
        <StatCard icon="💰" label="Fees received" value={inr(summary.totalIncome)} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="💸" label="Expenses" value={inr(summary.totalExpense)} color="var(--danger)" bg="var(--danger-bg)" />
        <StatCard icon="📊" label="Balance" value={inr(summary.netProfit)} color="var(--info)" bg="var(--info-bg)" />
        <StatCard icon="⏳" label="Fees still due (all)" value={inr(summary.totalDue)} color="var(--warning)" bg="var(--warning-bg)" />
      </div>
      {summary.expenseByCategory?.length > 0 && <div className="row-actions mb-4">{summary.expenseByCategory.map(c => <span key={c._id} className="badge badge-gray">{titleCase(c._id)}: {inr(c.total)}</span>)}</div>}

      <Card title={`${data.pagination.total || 0} expenses · ${inr(data.totalAmount)}`} action={<button className="btn btn-ghost btn-sm" disabled={!data.expenses.length} onClick={async () => {
        try {
          const { data: r } = await accountingAPI.getExpenses({ ...(month && { month }), limit: 500 });
          downloadCsv(`expenses-${month || 'all'}.csv`, [['Date', 'Category', 'Description', 'Paid To', 'Bill No', 'Mode', 'Amount'],
            ...r.data.expenses.map(e => [fmtDate(e.date), titleCase(e.category), e.description || e.title, e.paidTo, e.billNumber, titleCase(e.paymentMode), e.amount])]);
        } catch { toast.error('Export failed'); }
      }}><Icon e="⬇" size={16} /> CSV</button>}>
        {!data.expenses.length ? <p style={{ color: 'var(--gray-500)', textAlign: 'center', padding: 32 }}>No expenses recorded.</p> : (
          <div className="table-wrapper"><table>
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Paid to</th><th>Mode</th><th>Amount</th><th /></tr></thead>
            <tbody>{data.expenses.map(e => (
              <tr key={e._id}>
                <td>{fmtDate(e.date)}</td><td>{titleCase(e.category)}</td><td translate="no">{e.description || e.title}</td><td>{e.paidTo || '—'}</td><td>{titleCase(e.paymentMode)}</td><td><strong>{inr(e.amount)}</strong></td>
                <td>{e.category !== 'salary' && <div className="row-actions">
                  <button className="edit-only btn btn-ghost btn-sm" onClick={() => setForm({ _id: e._id, category: e.category, description: e.description || e.title, amount: e.amount, date: dateInput(e.date), paymentMode: e.paymentMode, paidTo: e.paidTo || '', billNumber: e.billNumber || '' })}>Edit</button>
                  <button className="edit-only btn btn-ghost btn-sm" onClick={() => remove(e)}>Delete</button></div>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination page={page} pages={data.pagination.pages} onPage={setPage} />
      </Card>

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Expense' : 'Record Expense'} footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></>}>
        {form && <div className="form-grid">
          <Field label="Description" required full value={form.description} onChange={v => setForm(f => ({ ...f, description: v }))} />
          <Field label="Category" value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} options={CATEGORIES} />
          <Field label="Amount (₹)" required type="number" min="1" value={form.amount} onChange={v => setForm(f => ({ ...f, amount: v }))} />
          <Field label="Date" type="date" value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} />
          <Field label="Payment mode" value={form.paymentMode} onChange={v => setForm(f => ({ ...f, paymentMode: v }))} options={MODES} />
          <Field label="Paid to" value={form.paidTo} onChange={v => setForm(f => ({ ...f, paidTo: v }))} />
          <Field label="Bill number" value={form.billNumber} onChange={v => setForm(f => ({ ...f, billNumber: v }))} />
        </div>}
      </Modal>
    </div>
  );
}
