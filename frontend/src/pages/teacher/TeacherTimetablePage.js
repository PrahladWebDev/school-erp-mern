import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { timetableAPI, classAPI } from '../../api';
import { Card, PageLoader, Tabs } from '../../components/common';
import { Field } from '../../components/common/forms';
import { TimetableView } from '../shared/FamilyViews';

export default function TeacherTimetablePage() {
  const { school } = useSelector(s => s.auth);
  const year = school?.currentAcademicYear;
  const [tab, setTab] = useState('mine');
  const [mine, setMine] = useState(null);
  const [classes, setClasses] = useState([]);
  const [pick, setPick] = useState({ classId: '', section: '' });
  const [tt, setTt] = useState(null);

  useEffect(() => { timetableAPI.getTeacher().then(r => setMine(r.data.data.timetable)).catch(() => { toast.error('Failed to load your timetable'); setMine({}); }); }, []);
  useEffect(() => { if (year) classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || [])).catch(() => {}); }, [year]);
  useEffect(() => {
    if (!pick.classId) return;
    timetableAPI.get({ classId: pick.classId, section: pick.section || undefined, academicYear: year }).then(r => setTt(r.data.data.timetable)).catch(() => setTt(null));
  }, [pick, year]);

  return (
    <div>
      <div className="page-header"><div className="page-header-left"><h1>Timetable</h1></div></div>
      <div className="mb-4"><Tabs tabs={[{ key: 'mine', label: 'My periods' }, { key: 'class', label: 'By class' }]} activeTab={tab} onTab={setTab} /></div>
      {tab === 'mine' ? (!mine ? <PageLoader /> : <TimetableView schedule={mine.schedule} showClass />) : <>
        <Card className="mb-4"><div className="form-grid">
          <Field label="Class" value={pick.classId} onChange={v => setPick({ classId: v, section: classes.find(c => c._id === v)?.sections?.[0] || '' })} options={[{ value: '', label: 'Select' }, ...classes.map(c => ({ value: c._id, label: c.name }))]} />
          <Field label="Section" value={pick.section} onChange={v => setPick(p => ({ ...p, section: v }))} options={[{ value: '', label: 'Whole class' }, ...(classes.find(c => c._id === pick.classId)?.sections || [])]} />
        </div></Card>
        {pick.classId && <TimetableView schedule={tt?.schedule} />}
      </>}
    </div>
  );
}
