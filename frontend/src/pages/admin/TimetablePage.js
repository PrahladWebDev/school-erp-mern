import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { timetableAPI, classAPI, teacherAPI } from '../../api';
import { Avatar, Card, EmptyState, Modal, PageLoader, Tabs } from '../../components/common';
import { Field } from '../../components/common/forms';
import { Icon } from '../../components/common/Icon';
import { errMsg, nameOf } from '../../utils/helpers';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const idOf = (x) => String(x?._id || x || '');
const overlap = (a, b) => a.startTime < b.endTime && b.startTime < a.endTime;
const byTime = (a, b) => (a.startTime || '').localeCompare(b.startTime || '');
const label = (t) => `${t.classId?.name || ''}${t.section ? ` ${t.section}` : ''}`;
const blank = { day: 'Monday', startTime: '', endTime: '', subject: '', teacherId: '', isBreak: false, breakLabel: '' };

// The admin plans the week here: class by class, or teacher by teacher
export default function TimetablePage() {
  const { school } = useSelector(s => s.auth);
  const year = school?.currentAcademicYear;
  const old = !!school?.oldSession;
  const [tables, setTables] = useState(null); // every class of the session
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [view, setView] = useState('class');
  const [pick, setPick] = useState({ classId: '', section: '' });
  const [teacherId, setTeacherId] = useState('');
  const [form, setForm] = useState(null);
  const [copy, setCopy] = useState(null); // { from, to: [] }
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => timetableAPI.getOverview().then(r => setTables(r.data.data.tables || []))
    .catch(err => { toast.error(errMsg(err, 'Failed to load the timetable')); setTables([]); }), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    classAPI.getAll({ academicYear: year }).then(r => setClasses(r.data.data.classes || [])).catch(() => toast.error('Failed to load classes'));
    teacherAPI.getAll({ limit: 500 }).then(r => setTeachers(r.data.data.teachers || [])).catch(() => {});
  }, [year]);

  const tableOf = (classId, section) => (tables || []).find(t => idOf(t.classId) === classId && (t.section || '') === (section || ''));
  const periodsOf = (t, day) => (t?.schedule.find(d => d.day === day)?.periods || []).slice().sort(byTime);

  // The school's bell times, taken from all tables: a free period is a bell time with no class
  const bells = useMemo(() => {
    const out = [];
    const count = {};
    (tables || []).forEach(t => t.schedule.forEach(d => d.periods.forEach(p => { if (!p.isBreak) { const k = `${p.startTime}|${p.endTime}`; count[k] = (count[k] || 0) + 1; } })));
    // The most used times win when two classes keep different ones
    Object.entries(count).sort((a, b) => b[1] - a[1]).forEach(([k]) => {
      const [startTime, endTime] = k.split('|');
      if (!out.some(b => overlap(b, { startTime, endTime }))) out.push({ startTime, endTime });
    });
    return out.sort(byTime);
  }, [tables]);
  const openDays = useMemo(() => DAYS.filter(day => (tables || []).some(t => periodsOf(t, day).length)), [tables]);

  // Everything one teacher teaches: { Monday: [period + table] }
  const weekOf = useCallback((id) => Object.fromEntries(DAYS.map(day => [day, (tables || []).flatMap(t => periodsOf(t, day).filter(p => idOf(p.teacherId) === id).map(p => ({ ...p, table: t }))).sort(byTime)])), [tables]);
  const loads = useMemo(() => teachers.map(t => {
    const week = weekOf(t._id);
    const busy = Object.values(week).flat().length;
    const free = openDays.reduce((n, d) => n + bells.filter(b => !week[d].some(p => overlap(p, b))).length, 0);
    return { t, busy, free };
  }), [teachers, weekOf, bells, openDays]);

  // Where a teacher already is at the time typed in the form
  const busyAt = (id) => {
    if (!form?.startTime || !form.endTime) return null;
    return weekOf(id)[form.day].find(p => overlap(p, form) && p._id !== form._id);
  };
  const formClass = classes.find(c => c._id === form?.classId);
  // Giving a teacher a period in a class that already has one then: that one is replaced
  const replaced = form?.assign ? periodsOf(tableOf(form.classId, form.section), form.day).filter(p => overlap(p, form)) : [];

  const saveSchedule = (classId, section, schedule) => timetableAPI.create({
    classId, section: section || undefined, academicYear: year,
    schedule: schedule.map(d => ({ day: d.day, periods: d.periods.map(p => ({ ...p, teacherId: idOf(p.teacherId) || undefined })) }))
  });
  const run = async (work, done, message) => {
    setSaving(true);
    try { await work(); toast.success(message); done?.(); await load(); }
    catch (err) { toast.error(errMsg(err, 'Failed to save')); } finally { setSaving(false); }
  };

  const save = () => {
    if (!form.classId) return toast.error('Select a class');
    if (!form.startTime || !form.endTime || (!form.isBreak && !form.subject.trim())) return toast.error('Fill all required fields');
    const drop = new Set([form._id, ...replaced.map(p => p._id)].filter(Boolean));
    const period = {
      startTime: form.startTime, endTime: form.endTime, isBreak: form.isBreak, subject: form.isBreak ? '' : form.subject.trim(),
      teacherId: form.isBreak ? undefined : form.teacherId || undefined, breakLabel: form.isBreak ? form.breakLabel || 'Break' : ''
    };
    const schedule = (tableOf(form.classId, form.section)?.schedule || []).map(d => ({ ...d, periods: d.periods.filter(p => !drop.has(p._id)) }));
    const day = schedule.find(d => d.day === form.day);
    if (day) day.periods.push(period); else schedule.push({ day: form.day, periods: [period] });
    const more = !form._id && !form.assign;
    return run(() => saveSchedule(form.classId, form.section, schedule),
      // Adding several: the form stays open for the next period, starting where this one ended
      () => setForm(more ? { ...blank, classId: form.classId, section: form.section, day: form.day, startTime: form.endTime } : null),
      form._id ? 'Period updated' : 'Period added');
  };
  const remove = (t, day, p) => window.confirm(`Remove ${p.isBreak ? p.breakLabel || 'break' : p.subject} on ${day} at ${p.startTime}?`) &&
    run(() => saveSchedule(idOf(t.classId), t.section, t.schedule.map(d => (d.day === day ? { ...d, periods: d.periods.filter(x => x._id !== p._id) } : d))), null, 'Period removed');
  const copyDay = () => {
    const t = tableOf(pick.classId, pick.section);
    const source = periodsOf(t, copy.from).map(({ _id, ...p }) => p);
    const schedule = [...t.schedule.filter(d => !copy.to.includes(d.day)), ...copy.to.map(day => ({ day, periods: source }))];
    return run(() => saveSchedule(pick.classId, pick.section, schedule), () => setCopy(null), `${copy.from} copied to ${copy.to.length} ${copy.to.length === 1 ? 'day' : 'days'}`);
  };
  const edit = (t, day, p) => setForm({ _id: p._id, classId: idOf(t.classId), section: t.section || '', day, startTime: p.startTime, endTime: p.endTime, subject: p.subject || '', teacherId: idOf(p.teacherId), isBreak: !!p.isBreak, breakLabel: p.breakLabel || '' });

  // Choosing a class for a teacher fills in the subject they teach there
  const chooseClass = (value) => {
    const [classId, section] = value.split('|');
    const cls = classes.find(c => c._id === classId);
    const now = periodsOf(tableOf(classId, section), form.day).find(p => overlap(p, form) && !p.isBreak);
    const own = cls?.subjects?.find(s => idOf(s.teacherId) === form.teacherId)?.name;
    setForm(f => ({ ...f, classId, section, subject: own || (now && !now.teacherId ? now.subject : '') || '' }));
  };

  if (!tables) return <PageLoader />;
  const table = tableOf(pick.classId, pick.section);
  const cls = classes.find(c => c._id === pick.classId);
  const teacher = teachers.find(t => t._id === teacherId);
  const week = teacher && weekOf(teacherId);
  const rooms = classes.flatMap(c => {
    const list = (c.sections?.length ? c.sections : ['']).map(s => [c._id, s, `${c.name} ${s}`.trim()]);
    return tableOf(c._id, '') && c.sections?.length ? [...list, [c._id, '', `${c.name} (whole class)`]] : list;
  });

  const tile = (t, day, p, showClass) => (
    <div key={p._id} className={`slot ${p.isBreak ? 'slot-break' : ''}`}>
      <strong>{p.isBreak ? <><Icon e="☕" size={16} /> {p.breakLabel || 'Break'}</> : p.subject}</strong>
      <span>{p.startTime} – {p.endTime}</span>
      {showClass ? <span>{label(t)}</span> : !p.isBreak && <span translate={p.teacherId ? 'no' : undefined}>{p.teacherName || 'No teacher'}</span>}
      <div className="edit-only slot-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => edit(t, day, p)}>Edit</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(t, day, p)}>Remove</button>
      </div>
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Timetable</h1><p>Session {year}</p></div>
        {view === 'class' && pick.classId && <button className="edit-only btn btn-primary" onClick={() => setForm({ ...blank, ...pick })}>+ Add Period</button>}
      </div>
      <Tabs tabs={[{ key: 'class', label: 'By class' }, { key: 'teacher', label: 'By teacher' }]} activeTab={view} onTab={setView} />

      {view === 'class' && <>
        <Card className="mb-4"><div className="form-grid">
          <Field label="Class" value={pick.classId} onChange={v => setPick({ classId: v, section: classes.find(c => c._id === v)?.sections?.[0] || '' })} options={[{ value: '', label: 'Select Class' }, ...classes.map(c => ({ value: c._id, label: c.name }))]} />
          <Field label="Section" value={pick.section} onChange={v => setPick(p => ({ ...p, section: v }))} options={[...(cls?.sections || []), { value: '', label: 'Whole class (no section)' }]} />
        </div></Card>
        {!pick.classId ? <EmptyState icon="📅" title="Select a class" /> : !DAYS.some(d => periodsOf(table, d).length)
          ? <EmptyState icon="📅" title="No periods yet" description={old ? 'This class had no timetable in this session.' : 'Add the periods of one day, then copy that day to the others.'} />
          : DAYS.filter(d => periodsOf(table, d).length).map(day => (
            <Card key={day} title={day} className="mb-4" action={<button className="edit-only btn btn-ghost btn-sm" onClick={() => setCopy({ from: day, to: [] })}>Copy to other days</button>}>
              <div className="slots">{periodsOf(table, day).map(p => tile(table, day, p))}</div>
            </Card>
          ))}
      </>}

      {view === 'teacher' && !teacher && (
        <Card title="Teachers">
          <div className="table-wrapper"><table>
            <thead><tr><th>Teacher</th><th>Periods a week</th><th>Free periods</th><th /></tr></thead>
            <tbody>{loads.map(({ t, busy, free }) => (
              <tr key={t._id}>
                <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar src={t.photo?.url} name={nameOf(t)} size="sm" /><strong translate="no">{nameOf(t)}</strong></div></td>
                <td>{busy}</td><td>{free}</td>
                <td><button className="btn btn-outline btn-sm" onClick={() => { setTeacherId(t._id); window.scrollTo(0, 0); }}>See week</button></td>
              </tr>
            ))}</tbody>
          </table></div>
          {!teachers.length && <p>No teachers yet.</p>}
        </Card>
      )}

      {view === 'teacher' && teacher && <>
        <Card className="mb-4"><div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar src={teacher.photo?.url} name={nameOf(teacher)} size="lg" />
          <select className="form-select" style={{ width: 240 }} aria-label="Teacher" value={teacherId} onChange={e => setTeacherId(e.target.value)}>{teachers.map(t => <option key={t._id} value={t._id}>{nameOf(t)}</option>)}</select>
          <span>{`${loads.find(l => l.t._id === teacherId)?.busy ?? 0} periods a week, ${loads.find(l => l.t._id === teacherId)?.free ?? 0} free`}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setTeacherId('')}>← All teachers</button>
        </div></Card>
        {!bells.length ? <EmptyState icon="📅" title="No bell times yet" description="Make the timetable of one class first. Its times are used to find free periods." /> : openDays.map(day => {
          const free = bells.filter(b => !week[day].some(p => overlap(p, b))).map(b => ({ ...b, free: true }));
          return (
            <Card key={day} title={day} className="mb-4">
              <div className="slots">{[...week[day], ...free].sort(byTime).map(p => (p.free
                ? <div key={p.startTime} className="slot slot-free"><strong>Free period</strong><span>{p.startTime} – {p.endTime}</span>
                  <div className="edit-only slot-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...blank, assign: true, classId: '', section: '', day, startTime: p.startTime, endTime: p.endTime, teacherId })}>Assign class</button></div></div>
                : tile(p.table, day, p, true)))}</div>
            </Card>
          );
        })}
      </>}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Period' : form?.assign ? 'Assign Period' : 'Add Period'} footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Close</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : form?._id ? 'Save' : form?.assign ? 'Assign' : 'Add'}</button></>}>
        {form && <div className="form-grid">
          {form.assign
            ? <Field label="Class" required full value={form.classId ? `${form.classId}|${form.section}` : ''} onChange={chooseClass} options={[{ value: '', label: 'Select Class' }, ...rooms.map(([c, s, name]) => {
              const now = periodsOf(tableOf(c, s), form.day).find(p => overlap(p, form));
              return { value: `${c}|${s}`, label: `${name}${now ? ` (now: ${now.isBreak ? now.breakLabel || 'Break' : `${now.subject}${now.teacherName ? `, ${now.teacherName}` : ''}`})` : ' (empty)'}` };
            })]} />
            : <p style={{ gridColumn: '1/-1', margin: 0 }}><strong>{formClass?.name}{form.section ? ` ${form.section}` : ''}</strong></p>}
          <Field label="Day" value={form.day} disabled={!!form.assign} onChange={v => setForm(f => ({ ...f, day: v }))} options={DAYS} />
          {!form.assign && <Field label="Type" value={form.isBreak ? 'break' : 'class'} onChange={v => setForm(f => ({ ...f, isBreak: v === 'break' }))} options={[{ value: 'class', label: 'Class Period' }, { value: 'break', label: 'Break / Lunch' }]} />}
          <Field label="Start Time" required type="time" value={form.startTime} onChange={v => setForm(f => ({ ...f, startTime: v }))} />
          <Field label="End Time" required type="time" value={form.endTime} onChange={v => setForm(f => ({ ...f, endTime: v }))} />
          {form.isBreak ? <Field label="Break Label" full value={form.breakLabel} onChange={v => setForm(f => ({ ...f, breakLabel: v }))} placeholder="Lunch Break" /> : <>
            <Field label="Subject" required full list="class-subjects" autoComplete="off" value={form.subject} placeholder="Mathematics" onChange={v => {
              // A subject from the Classes page brings its teacher along
              const found = formClass?.subjects?.find(x => x.name === v);
              setForm(f => ({ ...f, subject: v, ...(!f.assign && found?.teacherId && { teacherId: idOf(found.teacherId) }) }));
            }} />
            <datalist id="class-subjects">{(formClass?.subjects || []).map(x => <option key={x.name} value={x.name} />)}</datalist>
            <Field label="Teacher" full disabled={!!form.assign} value={form.teacherId} onChange={v => setForm(f => ({ ...f, teacherId: v }))} options={[{ value: '', label: 'Not set' }, ...teachers.map(t => {
              const at = busyAt(t._id);
              return { value: t._id, label: `${nameOf(t)}${at ? ` (busy: ${label(at.table)})` : ''}` };
            })]} />
          </>}
          {replaced.length > 0 && <div className="note note-warning" style={{ gridColumn: '1/-1' }}>{`This replaces ${replaced.map(p => (p.isBreak ? p.breakLabel || 'Break' : `${p.subject}${p.teacherName ? ` (${p.teacherName})` : ''}`)).join(', ')} in the class timetable.`}</div>}
        </div>}
      </Modal>

      <Modal isOpen={!!copy} onClose={() => setCopy(null)} title={`Copy ${copy?.from || ''}`} footer={<>
        <button className="btn btn-ghost" onClick={() => setCopy(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={copyDay} disabled={saving || !copy?.to.length}>{saving ? 'Copying...' : 'Copy'}</button></>}>
        {copy && <>
          <p style={{ marginTop: 0 }}>{`Copy all periods of ${copy.from} to:`}</p>
          <div className="seg">{DAYS.filter(d => d !== copy.from).map(d => <button key={d} type="button" className={copy.to.includes(d) ? 'on' : ''} aria-pressed={copy.to.includes(d)} onClick={() => setCopy(c => ({ ...c, to: c.to.includes(d) ? c.to.filter(x => x !== d) : [...c.to, d] }))}>{d}</button>)}</div>
          <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={() => setCopy(c => ({ ...c, to: DAYS.filter(d => d !== c.from) }))}>Select all</button>
          {copy.to.some(d => periodsOf(table, d).length) && <div className="note note-warning mt-4">{`These days already have periods, which will be replaced: ${copy.to.filter(d => periodsOf(table, d).length).join(', ')}`}</div>}
        </>}
      </Modal>
    </div>
  );
}
