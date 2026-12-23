import React, { useEffect, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { homeworkAPI } from '../../api';
import { Card, PageLoader, EmptyState } from '../../components/common';
import { useChildren, ChildPicker, NoChild } from '../../components/common/forms';
import { fmtDate, todayStr, dateInput } from '../../utils/helpers';
import toast from 'react-hot-toast';

export default function ParentHomeworkPage() {
  const kids = useChildren();
  const childId = kids.child?._id;
  const [homeworks, setHomeworks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!childId) return;
    setLoading(true);
    homeworkAPI.getAll({ limit: 50, studentId: childId })
      .then(r => setHomeworks(r.data.data.homeworks || []))
      .catch(() => toast.error('Failed to load homework'))
      .finally(() => setLoading(false));
  }, [childId]);

  if (kids.loading) return <PageLoader />;
  if (!kids.child) return <NoChild />;
  if (loading) return <PageLoader />;

  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Homework</h1></div></div>
      <ChildPicker {...kids} />
      {homeworks.length === 0
        ? <EmptyState icon="📚" title="No homework" description="Homework assigned to your child's class will appear here" />
        : <Card title={`Active Homework (${homeworks.length})`}>
          <div className="table-wrapper"><table>
            <thead><tr><th>Subject</th><th>Title</th><th>Description</th><th>Due Date</th><th>Status</th></tr></thead>
            <tbody>
              {homeworks.map(hw => {
                const overdue = dateInput(hw.dueDate) < todayStr() && hw.status === 'active';
                return (
                  <tr key={hw._id}>
                    <td style={{ fontWeight: 500 }}>{hw.subject}</td>
                    <td translate="no">{hw.title}</td>
                    <td translate="no" style={{ minWidth: 180, whiteSpace: 'pre-wrap', color: 'var(--gray-500)' }}>{hw.description || '—'}{hw.attachments?.map(a => <div key={a.url}><a href={a.url} target="_blank" rel="noreferrer"><Icon e="📎" size={16} /> {a.name}</a></div>)}</td>
                    <td style={{ color: overdue ? 'var(--danger)' : undefined }}>{fmtDate(hw.dueDate)}{withIcon(overdue ? ' ⚠️' : '')}</td>
                    <td><span className={`badge badge-${hw.status === 'active' ? 'success' : 'gray'}`}>{hw.status}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </Card>
      }
    </div>
  );
}
