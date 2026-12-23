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
        <StatCard icon="💰" label="Overdue fees" value={inr(data.fees.overdueAmount)} color="var(--danger)" bg="var(--danger-bg)" />
        <StatCard icon="📋" label="Total fees due" value={inr(data.fees.dueAmount)} color="var(--warning)" bg="var(--warning-bg)" />
        <StatCard icon="✅" label="Attendance" value={data.attendance.total ? `${data.attendance.percentage}%` : '—'} color="var(--success)" bg="var(--success-bg)" />
        <StatCard icon="📚" label="Homework to do" value={data.homeworkCount} />
      </div>

      <div className="grid-2">
        <Card title="Recent Homework" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/parent/homework')}>View All</button>}>
          {data.homeworks.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.97rem' }}>No active homework</p>
            : data.homeworks.map(hw => (
              <div key={hw._id} className="list-row"><strong translate="no">{hw.subject} — {hw.title}</strong><small>Due: {fmtDate(hw.dueDate)}</small></div>
            ))
          }
        </Card>

        <Card title="Notices" action={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/parent/notices')}>View All</button>}>
          {data.notices.length === 0
            ? <p style={{ color: 'var(--gray-400)', fontSize: '0.97rem' }}>No notices</p>
            : data.notices.map(n => (
              <div key={n._id} className="list-row"><strong translate="no">{n.title}</strong><small>{fmtDate(n.publishDate)}</small></div>
            ))
          }
        </Card>
      </div>
    </div>
  );
}
