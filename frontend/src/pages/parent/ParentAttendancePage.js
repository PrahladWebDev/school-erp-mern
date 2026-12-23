import React, { useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { attendanceAPI } from '../../api';
import { useChildren, ChildPicker, NoChild } from '../../components/common/forms';
import { fmtDate } from '../../utils/helpers';
import { Card, PageLoader, ProgressBar } from '../../components/common';
import toast from 'react-hot-toast';

const STATUS_BADGE = {
  present: 'badge-success',
  absent:  'badge-danger',
  late:    'badge-warning',
  leave:   'badge-info',
};

export default function ParentAttendancePage() {
  const kids = useChildren();
  const selectedChild = kids.child;
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  useEffect(() => {
    if (!selectedChild?._id) return;
    setRecordsLoading(true);
    attendanceAPI.getStudentHistory(selectedChild._id, { month })
      .then(r => {
        // Backend returns { attendance: [{ date, status, remarks }], summary: {...} }
        setRecords(r.data.data.attendance || []);
        setSummary(r.data.data.summary || null);
      })
      .catch(() => toast.error('Failed to load attendance'))
      .finally(() => setRecordsLoading(false));
  }, [selectedChild?._id, month]);

  const pct = summary?.percentage ?? 0;
  const sortedRecords = [...records].sort((a, b) => new Date(b.date) - new Date(a.date));

  if (kids.loading) return <PageLoader />;
  if (!selectedChild) return <NoChild />;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Child Attendance</h1>
        </div>
        <input className="form-input" type="month" value={month}
          onChange={e => setMonth(e.target.value)} style={{ width: 180 }} />
      </div>

      <ChildPicker {...kids} />

      {recordsLoading ? <PageLoader /> : (
        <>
          <div className="grid-4 mb-5">
            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--success-bg)', color: 'var(--success)' }}><Icon e="✅" size={16} /></div>
              <div className="stat-info"><div className="stat-value">{summary?.present ?? 0}</div><div className="stat-label">Present</div></div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}><Icon e="❌" size={16} /></div>
              <div className="stat-info"><div className="stat-value">{summary?.absent ?? 0}</div><div className="stat-label">Absent</div></div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}><Icon e="⏰" size={16} /></div>
              <div className="stat-info"><div className="stat-value">{summary?.late ?? 0}</div><div className="stat-label">Late</div></div>
            </div>
            <div className="stat-card">
              <div className="stat-icon" style={{ background: 'var(--info-bg)', color: 'var(--info)' }}><Icon e="📊" size={16} /></div>
              <div className="stat-info"><div className="stat-value">{pct}%</div><div className="stat-label">Attendance %</div></div>
            </div>
          </div>

          <Card title="Attendance Overview">
            <ProgressBar value={pct} />
            {summary?.total > 0 && pct < 75 && (
              <p style={{ color: 'var(--danger)', fontSize: '0.97rem', marginTop: 12 }}>
                <Icon e="⚠️" size={16} /> Attendance is below 75%. Please ensure regular attendance.
              </p>
            )}
          </Card>

          <Card title="Day-wise Record" className="mt-4">
            {sortedRecords.length === 0
              ? <p style={{ color: 'var(--gray-400)', textAlign: 'center', padding: 24 }}>No records for this month</p>
              : <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Day</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {sortedRecords.map((r, i) => (
                        <tr key={i}>
                          <td>{fmtDate(r.date)}</td>
                          <td style={{ color: 'var(--gray-500)' }}>{new Date(r.date).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' })}</td>
                          <td>
                            <span className={`badge ${STATUS_BADGE[r.status] || 'badge-gray'}`} style={{ textTransform: 'capitalize' }}>
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
            }
          </Card>
        </>
      )}
    </div>
  );
}
