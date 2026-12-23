import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { schoolAPI } from '../../api';
import { Card, PageLoader, Pagination, SearchInput } from '../../components/common';
import { fmtDateTime, titleCase, errMsg } from '../../utils/helpers';

const MODULES = ['student', 'teacher', 'attendance', 'fees', 'exam', 'homework', 'notice_board', 'leave', 'class', 'timetable', 'accounting', 'admission', 'library', 'transport', 'calendar', 'scholarship', 'school'];
const VERB = { CREATE: 'Added', UPDATE: 'Changed', DELETE: 'Removed' };

export default function ActivityLogPage() {
  const [filters, setFilters] = useState({ module: '', search: '', page: 1 });
  const [data, setData] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => {
      schoolAPI.getActivity(Object.fromEntries(Object.entries(filters).filter(([, v]) => v)))
        .then(r => setData(r.data.data)).catch(err => toast.error(errMsg(err, 'Failed to load the activity log')));
    }, 250);
    return () => clearTimeout(t);
  }, [filters]);

  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Activity Log</h1><p>Every change made in your school, kept for one year</p></div></div>
      <div className="card mb-4"><div className="filter-bar">
        <SearchInput value={filters.search} onChange={v => setFilters(f => ({ ...f, search: v, page: 1 }))} placeholder="User name..." />
        <select className="form-select" style={{ width: 180 }} aria-label="Section" value={filters.module} onChange={e => setFilters(f => ({ ...f, module: e.target.value, page: 1 }))}>
          <option value="">Everything</option>{MODULES.map(m => <option key={m} value={m}>{titleCase(m)}</option>)}
        </select>
      </div></div>
      {!data ? <PageLoader /> : <Card>
        <div className="table-wrapper"><table>
          <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th><th>Result</th></tr></thead>
          <tbody>{data.logs.map(l => (
            <tr key={l._id}>
              <td>{fmtDateTime(l.timestamp)}</td>
              <td><strong>{l.userName || 'Unknown'}</strong><div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{titleCase(l.userRole)}</div></td>
              <td>{VERB[l.action] || titleCase(l.action)} · {titleCase(l.module)}</td>
              <td style={{ fontSize: '0.88rem', color: 'var(--gray-500)', wordBreak: 'break-all' }}>{l.endpoint?.split('?')[0].replace('/api/', '')}</td>
              <td>{l.success ? <span className="badge badge-success">Done</span> : <span className="badge badge-danger" title={l.errorMessage}>Failed</span>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {!data.logs.length && <p style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>No activity found.</p>}
        <Pagination page={filters.page} pages={data.pagination.pages} onPage={p => setFilters(f => ({ ...f, page: p }))} />
      </Card>}
    </div>
  );
}
