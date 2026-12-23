import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { feesAPI, homeworkAPI, noticeAPI, attendanceAPI } from '../../api';
import { useChildren, ChildPicker, NoChild } from '../../components/common/forms';
import { fmtDate, inr } from '../../utils/helpers';
import { Card, StatCard, PageLoader } from '../../components/common';
import toast from 'react-hot-toast';

export default function ParentDashboard() {
  const [data, setData] = useState({ fees: {}, homeworks: [], notices: [], attendance: {} });
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const kids = useChildren();
  const childId = kids.child?._id;

  useEffect(() => {
    if (!childId) return;
    setLoading(true);
    Promise.all([
      feesAPI.getStudentFees(childId), homeworkAPI.getAll({ limit: 5, studentId: childId }),
      noticeAPI.getAll({ limit: 5 }), attendanceAPI.getStudentHistory(childId)
    ]).then(([f, h, n, a]) => setData({
      fees: f.data.data.summary, homeworks: h.data.data.homeworks || [], homeworkCount: h.data.data.pagination.total,
      notices: n.data.data.notices || [], attendance: a.data.data.summary
    })).catch(() => toast.error('Failed to load data')).finally(() => setLoading(false));
  }, [childId]);

  if (kids.loading) return <PageLoader />;
  if (!kids.child) return <NoChild />;
  if (loading) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>Parent Dashboard</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p>
        </div>
      </div>

      <ChildPicker {...kids} />

      <div className="grid-4 mb-5">
        <StatCard icon="💰" label="Overdue fees" value={inr(data.fees.overdueAmount)} color="#dc2626" bg="#fef2f2" />
        <StatCard icon="📋" label="Total fees due" value={inr(data.fees.dueAmount)} color="#d97706" bg="#fffbeb" />
        <StatCard icon="✅" label="Attendance" value={data.attendance.total ? `${data.attendance.percentage}%` : '—'} color="#16a34a" bg="#f0fdf4" />
        <StatCard icon="📚" label="Homework to do" value={data.homeworkCount} color="#1e3a5f" bg="#e8f0fe" />
      </div>

      <div className="grid-2">
        <Card title="Recent Homework" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/parent/homework')}>View All</button>}>
          {data.homeworks.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.875rem' }}>No active homework</p>
            : data.homeworks.map(hw => (
              <div key={hw._id} style={{ padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
                <div translate="no" style={{ fontWeight: 500, fontSize: '0.875rem' }}>{hw.subject} — {hw.title}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--gray-400)', marginTop: 2 }}>Due: {fmtDate(hw.dueDate)}</div>
              </div>
            ))
          }
        </Card>

        <Card title="Notices" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/parent/notices')}>View All</button>}>
          {data.notices.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.875rem' }}>No notices</p>
            : data.notices.map(n => (
              <div key={n._id} style={{ padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
                <div translate="no" style={{ fontWeight: 500, fontSize: '0.875rem' }}>{n.title}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--gray-400)', marginTop: 2 }}>{new Date(n.publishDate).toLocaleDateString('en-IN')}</div>
              </div>
            ))
          }
        </Card>
      </div>
    </div>
  );
}
