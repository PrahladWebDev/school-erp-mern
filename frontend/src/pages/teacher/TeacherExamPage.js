import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { examAPI } from '../../api';
import { Card, PageLoader, EmptyState } from '../../components/common';
import { fmtDate, titleCase } from '../../utils/helpers';

const COLOR = { upcoming: 'info', ongoing: 'warning', completed: 'success', cancelled: 'danger' };

export default function TeacherExamPage() {
  const navigate = useNavigate();
  const { school } = useSelector(s => s.auth);
  const year = school?.currentAcademicYear;
  const [exams, setExams] = useState(null);
  useEffect(() => {
    if (year) examAPI.getAll({ academicYear: year }).then(r => setExams(r.data.data.exams || [])).catch(() => { toast.error('Failed to load exams'); setExams([]); });
  }, [year]);
  if (!exams) return <PageLoader />;
  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Exams</h1><p>Class teachers enter marks for all subjects, subject teachers for their own</p></div></div>
      {!exams.length ? <EmptyState icon="📝" title="No exams yet" /> : <Card><div className="table-wrapper"><table>
        <thead><tr><th>Exam</th><th>Class</th><th>Dates</th><th>Status</th><th /></tr></thead>
        <tbody>{exams.map(e => (
          <tr key={e._id}>
            <td><strong>{e.name}</strong><div style={{ fontSize: '0.78rem', color: 'var(--gray-500)' }}>{titleCase(e.examType)}</div></td>
            <td>{e.className}</td><td>{fmtDate(e.startDate)}{e.endDate && ` to ${fmtDate(e.endDate)}`}</td>
            <td><span className={`badge badge-${COLOR[e.status]}`}>{e.isResultPublished ? 'published' : e.status}</span></td>
            <td>{e.status !== 'cancelled' && <button className="btn btn-primary btn-sm" onClick={() => navigate(`/teacher/exams/${e._id}/marks`)}>{e.isResultPublished ? 'View Marks' : 'Enter Marks'}</button>}</td>
          </tr>
        ))}</tbody>
      </table></div></Card>}
    </div>
  );
}
