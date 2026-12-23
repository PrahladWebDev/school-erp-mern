import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { libraryAPI, teacherAPI } from '../../api';
import { Card, PageLoader, SearchInput, Pagination, Modal, Tabs } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { inr, fmtDate, errMsg, nameOf } from '../../utils/helpers';

const TABS = [{ key: 'books', label: '📚 Books' }, { key: 'issued', label: '📤 Issued' }, { key: 'overdue', label: '⚠️ Overdue' }, { key: 'history', label: '🕘 Returned' }];
const BLANK = { title: '', author: '', isbn: '', accessionNumber: '', category: '', publisher: '', shelf: '', price: '', totalCopies: 1 };

export default function LibraryPage() {
  const { school } = useSelector(s => s.auth);
  const [tab, setTab] = useState('books');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [book, setBook] = useState(null);
  const [issue, setIssue] = useState(null);
  const [ret, setRet] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    const params = { page, limit: 25, ...(search && { search }) };
    const call = tab === 'books' ? libraryAPI.getBooks(params)
      : libraryAPI.getIssues({ ...params, ...(tab === 'overdue' ? { overdue: 'true' } : { status: tab === 'issued' ? 'issued' : 'returned' }) });
    return call.then(r => setData({ tab, ...r.data.data })).catch(err => toast.error(errMsg(err, 'Failed to load library')));
  }, [tab, search, page]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);
  useEffect(() => { teacherAPI.getAll({ limit: 500 }).then(r => setTeachers(r.data.data.teachers || [])).catch(() => {}); }, []);

  const act = async (fn, done) => {
    setSaving(true);
    try { const { data: r } = await fn(); toast.success(r.message || 'Saved'); done?.(); await load(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const saveBook = () => {
    if (!book.title.trim()) return toast.error('Title is required');
    const { _id, ...b } = book;
    const body = { ...Object.fromEntries(Object.keys(BLANK).map(k => [k, b[k] ?? ''])), price: Number(b.price) || 0, totalCopies: Number(b.totalCopies) || 1 };
    act(() => (_id ? libraryAPI.updateBook(_id, body) : libraryAPI.createBook(body)), () => setBook(null));
  };
  const saveIssue = () => {
    const borrowerId = issue.borrowerType === 'student' ? issue.student?._id : issue.teacherId;
    if (!borrowerId) return toast.error('Select who is taking the book');
    act(() => libraryAPI.issue({ bookId: issue.book._id, borrowerType: issue.borrowerType, borrowerId, dueDate: issue.dueDate || undefined }), () => setIssue(null));
  };
  const ready = data?.tab === tab;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Library</h1><p>Loan period and fine per day are set in School Settings</p></div>
        <div className="row-actions">
          {tab === 'overdue' && <button className="btn btn-outline" disabled={saving} onClick={() => act(libraryAPI.remind)}><Icon e="🔔" size={16} /> Remind All</button>}
          <button className="btn btn-primary" onClick={() => setBook(BLANK)}>+ Add Book</button>
        </div>
      </div>
      <div className="mb-4"><Tabs tabs={TABS} activeTab={tab} onTab={t => { setTab(t); setPage(1); }} /></div>
      <div className="mb-4"><SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder={tab === 'books' ? 'Title, author, ISBN or accession no...' : 'Borrower, book or admission no...'} /></div>

      {!ready ? <PageLoader /> : <Card title={`${data.pagination.total} ${tab === 'books' ? 'books' : 'records'}`}>
        <div className="table-wrapper"><table>
          {tab === 'books' ? <>
            <thead><tr><th>Book</th><th>Accession</th><th>Category</th><th>Shelf</th><th>Available</th><th /></tr></thead>
            <tbody>{data.books.map(b => (
              <tr key={b._id}><td><strong>{b.title}</strong><div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{b.author}</div></td>
                <td>{b.accessionNumber}</td><td>{b.category}</td><td>{b.shelf || '—'}</td>
                <td><span className={`badge badge-${b.availableCopies ? 'success' : 'danger'}`}>{b.availableCopies} of {b.totalCopies}</span></td>
                <td><div className="row-actions">
                  <button className="btn btn-primary btn-sm" disabled={!b.availableCopies} onClick={() => setIssue({ book: b, borrowerType: 'student', student: null, teacherId: '', dueDate: '' })}>Issue</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setBook(b)}>Edit</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => window.confirm(`Remove "${b.title}"?`) && act(() => libraryAPI.deleteBook(b._id))}>Remove</button>
                </div></td></tr>
            ))}</tbody></> : <>
            <thead><tr><th>Borrower</th><th>Book</th><th>Issued</th><th>Due</th><th>{tab === 'history' ? 'Returned' : 'Fine so far'}</th><th /></tr></thead>
            <tbody>{data.issues.map(i => (
              <tr key={i._id}><td><strong>{i.borrowerName}</strong><div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{i.borrowerCode} {i.className && `· ${i.className}`}</div></td>
                <td>{i.bookTitle}<div style={{ fontSize: '0.9rem', color: 'var(--gray-500)' }}>{i.accessionNumber}</div></td><td>{fmtDate(i.issueDate)}</td>
                <td style={{ color: i.isOverdue ? 'var(--danger)' : undefined }}>{fmtDate(i.dueDate)}</td>
                <td>{tab === 'history' ? fmtDate(i.returnDate) : i.fine ? inr(i.fine) : '—'}</td>
                <td>{tab === 'history'
                  ? (i.fine > 0 ? (i.finePaid ? <span className="badge badge-success">Fine {inr(i.fine)} paid</span> : <button className="btn btn-outline btn-sm" onClick={() => act(() => libraryAPI.payFine(i._id))}>Collect fine {inr(i.fine)}</button>) : '')
                  : <button className="btn btn-primary btn-sm" onClick={() => setRet({ issue: i, fine: String(i.fine || 0), finePaid: true, lost: false })}>Return</button>}</td></tr>
            ))}</tbody></>}
        </table></div>
        {!data.pagination.total && <p style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>Nothing here.</p>}
        <Pagination page={page} pages={data.pagination.pages} onPage={setPage} />
      </Card>}

      <Modal isOpen={!!book} onClose={() => setBook(null)} title={book?._id ? 'Edit Book' : 'Add Book'} footer={<>
        <button className="btn btn-ghost" onClick={() => setBook(null)}>Cancel</button><button className="btn btn-primary" onClick={saveBook} disabled={saving}>Save</button></>}>
        {book && <div className="form-grid">
          <Field label="Title" required full value={book.title} onChange={v => setBook(b => ({ ...b, title: v }))} />
          {[['author', 'Author'], ['publisher', 'Publisher'], ['isbn', 'ISBN'], ['category', 'Category'], ['shelf', 'Shelf']].map(([k, l]) => <Field key={k} label={l} value={book[k]} onChange={v => setBook(b => ({ ...b, [k]: v }))} />)}
          <Field label="Accession number" value={book.accessionNumber} onChange={v => setBook(b => ({ ...b, accessionNumber: v }))} placeholder="Automatic if blank" />
          <Field label="Copies" type="number" min="1" value={book.totalCopies} onChange={v => setBook(b => ({ ...b, totalCopies: v }))} />
          <Field label="Price (₹)" type="number" min="0" value={book.price} onChange={v => setBook(b => ({ ...b, price: v }))} hint="Charged if a copy is lost" />
        </div>}
      </Modal>
      <Modal isOpen={!!issue} onClose={() => setIssue(null)} title={`Issue: ${issue?.book.title}`} footer={<>
        <button className="btn btn-ghost" onClick={() => setIssue(null)}>Cancel</button><button className="btn btn-primary" onClick={saveIssue} disabled={saving}>Issue Book</button></>}>
        {issue && <>
          <div className="seg mb-4">{['student', 'teacher'].map(t => <button key={t} type="button" className={issue.borrowerType === t ? 'on' : ''} onClick={() => setIssue(i => ({ ...i, borrowerType: t }))}>{t === 'student' ? 'Student' : 'Staff'}</button>)}</div>
          <div className="form-grid">
            {issue.borrowerType === 'student' ? <StudentPicker value={issue.student} onChange={s => setIssue(i => ({ ...i, student: s }))} />
              : <Field label="Staff member" required full value={issue.teacherId} onChange={v => setIssue(i => ({ ...i, teacherId: v }))} options={[{ value: '', label: 'Select' }, ...teachers.map(t => ({ value: t._id, label: nameOf(t) }))]} />}
            <Field label="Return by" type="date" value={issue.dueDate} onChange={v => setIssue(i => ({ ...i, dueDate: v }))} hint={`Blank = ${school?.libraryLoanDays || 'the usual number of'} days`} />
          </div>
        </>}
      </Modal>
      <Modal isOpen={!!ret} onClose={() => setRet(null)} title="Return Book" footer={<>
        <button className="btn btn-ghost" onClick={() => setRet(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={saving} onClick={() => act(() => libraryAPI.returnBook(ret.issue._id, { fine: ret.fine, finePaid: ret.finePaid, lost: ret.lost }), () => setRet(null))}>{ret?.lost ? 'Mark as Lost' : 'Take Back'}</button></>}>
        {ret && <>
          <p style={{ marginTop: 0 }}><strong>{ret.issue.bookTitle}</strong> from {ret.issue.borrowerName}, due {fmtDate(ret.issue.dueDate)}</p>
          <label style={{ display: 'flex', gap: 8, marginBottom: 12 }}><input type="checkbox" checked={ret.lost} onChange={e => setRet(r => ({ ...r, lost: e.target.checked, fine: e.target.checked ? '' : String(r.issue.fine || 0) }))} /> The book is lost</label>
          <Field label="Fine (₹)" type="number" min="0" value={ret.fine} onChange={v => setRet(r => ({ ...r, fine: v }))} hint={ret.lost ? 'Blank = book price plus the late fine' : undefined} />
          <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={ret.finePaid} onChange={e => setRet(r => ({ ...r, finePaid: e.target.checked }))} /> Fine is paid now</label>
        </>}
      </Modal>
    </div>
  );
}
