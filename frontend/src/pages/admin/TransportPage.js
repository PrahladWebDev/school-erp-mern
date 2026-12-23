import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import toast from 'react-hot-toast';
import { transportAPI } from '../../api';
import { Card, PageLoader, EmptyState, Modal } from '../../components/common';
import { Field, StudentPicker } from '../../components/common/forms';
import { inr, errMsg, downloadCsv } from '../../utils/helpers';

const stop = () => ({ name: '', pickupTime: '', dropTime: '', monthlyFee: '' });

export default function TransportPage() {
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [route, setRoute] = useState(null); // route whose students are shown
  const [students, setStudents] = useState([]);
  const [add, setAdd] = useState({ student: null, stopName: '', addFees: true });
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => transportAPI.getAll().then(r => setRoutes(r.data.data.routes || []))
    .catch(err => toast.error(errMsg(err, 'Failed to load routes'))).finally(() => setLoading(false)), []);
  useEffect(() => { load(); }, [load]);

  const openRoute = async (r) => {
    setAdd({ student: null, stopName: r.stops[0]?.name || '', addFees: true });
    try { setStudents((await transportAPI.getStudents(r._id)).data.data.students); setRoute(r); } catch (err) { toast.error(errMsg(err)); }
  };
  const act = async (fn, done) => {
    setSaving(true);
    try { const { data } = await fn(); toast.success(data.message || 'Saved'); await load(); await done?.(); }
    catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const save = () => {
    if (!form.name.trim() || !form.stops.some(s => s.name.trim())) return toast.error('Route name and one stop are required');
    const { _id, passengers, ...body } = form;
    body.capacity = Number(body.capacity) || 40;
    act(() => (_id ? transportAPI.update(_id, body) : transportAPI.create(body)), () => setForm(null));
  };
  const setStop = (i, k, v) => setForm(f => ({ ...f, stops: f.stops.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  if (loading) return <PageLoader />;
  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Transport</h1><p>Routes, stops and the students on each bus</p></div>
        <button className="btn btn-primary" onClick={() => setForm({ name: '', vehicleNumber: '', driverName: '', driverMobile: '', capacity: 40, stops: [stop()] })}>+ Add Route</button>
      </div>
      {!routes.length ? <EmptyState icon="🚌" title="No routes yet" /> : <div className="grid-2">{routes.map(r => (
        <Card key={r._id} title={r.name} action={<span className={`badge badge-${r.passengers >= r.capacity ? 'danger' : 'success'}`}>{r.passengers} of {r.capacity} seats</span>}>
          <p style={{ fontSize: '0.97rem', color: 'var(--gray-500)', margin: '0 0 8px' }}>{[r.vehicleNumber, r.driverName, r.driverMobile].filter(Boolean).join(' · ') || 'No vehicle details'}</p>
          {r.stops.map(s => <div key={s._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.97rem', padding: '4px 0', borderBottom: '1px solid var(--gray-100)' }}><span>{s.pickupTime && `${s.pickupTime} `}<strong>{s.name}</strong>{s.dropTime && ` (drop ${s.dropTime})`}</span><span>{s.monthlyFee ? `${inr(s.monthlyFee)}/month` : 'Free'}</span></div>)}
          <div className="row-actions mt-4">
            <button className="btn btn-primary btn-sm" onClick={() => openRoute(r)}>Students</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setForm({ ...r, vehicleNumber: r.vehicleNumber || '', driverName: r.driverName || '', driverMobile: r.driverMobile || '' })}>Edit</button>
            {!r.passengers && <button className="btn btn-ghost btn-sm" onClick={() => window.confirm(`Remove ${r.name}?`) && act(() => transportAPI.delete(r._id))}>Remove</button>}
          </div>
        </Card>
      ))}</div>}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?._id ? 'Edit Route' : 'Add Route'} size="modal-lg" footer={<>
        <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>Save</button></>}>
        {form && <>
          <div className="form-grid">
            <Field label="Route name" required value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
            <Field label="Vehicle number" value={form.vehicleNumber} onChange={v => setForm(f => ({ ...f, vehicleNumber: v }))} />
            <Field label="Driver" value={form.driverName} onChange={v => setForm(f => ({ ...f, driverName: v }))} />
            <Field label="Driver mobile" type="tel" maxLength={10} value={form.driverMobile} onChange={v => setForm(f => ({ ...f, driverMobile: v }))} />
            <Field label="Seats" type="number" min="1" value={form.capacity} onChange={v => setForm(f => ({ ...f, capacity: v }))} />
          </div>
          <div className="table-wrapper"><table><thead><tr><th>Stop</th><th>Pickup</th><th>Drop</th><th>Monthly fee (₹)</th><th /></tr></thead>
            <tbody>{form.stops.map((s, i) => <tr key={i}>
              <td><input className="form-input" aria-label="Stop name" value={s.name} onChange={e => setStop(i, 'name', e.target.value)} /></td>
              <td><input className="form-input" type="time" aria-label="Pickup time" value={s.pickupTime || ''} onChange={e => setStop(i, 'pickupTime', e.target.value)} /></td>
              <td><input className="form-input" type="time" aria-label="Drop time" value={s.dropTime || ''} onChange={e => setStop(i, 'dropTime', e.target.value)} /></td>
              <td><input className="form-input" type="number" min="0" aria-label="Monthly fee" value={s.monthlyFee} onChange={e => setStop(i, 'monthlyFee', e.target.value)} /></td>
              <td><button type="button" className="btn btn-ghost btn-sm" aria-label="Remove stop" onClick={() => setForm(f => ({ ...f, stops: f.stops.filter((_, j) => j !== i) }))}><Icon e="✕" size={16} /></button></td>
            </tr>)}</tbody></table></div>
          <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={() => setForm(f => ({ ...f, stops: [...f.stops, stop()] }))}>+ Add stop</button>
        </>}
      </Modal>

      <Modal isOpen={!!route} onClose={() => setRoute(null)} title={`${route?.name}: ${students.length} students`} size="modal-lg" footer={
        <button className="btn btn-ghost" disabled={!students.length} onClick={() => downloadCsv(`${route.name}.csv`, [['Stop', 'Student', 'Admission No', 'Class', 'Parent', 'Mobile'], ...students.map(s => [s.stopName, s.name, s.admissionNumber, s.className, s.guardianName, s.guardianMobile])])}><Icon e="⬇" size={16} /> CSV</button>}>
        {route && <>
          <div className="form-grid">
            <StudentPicker value={add.student} onChange={s => setAdd(a => ({ ...a, student: s }))} label="Add a student" />
            <Field label="Stop" value={add.stopName} onChange={v => setAdd(a => ({ ...a, stopName: v }))} options={route.stops.map(s => s.name)} />
          </div>
          <label style={{ display: 'flex', gap: 8, fontSize: '0.97rem', marginBottom: 12 }}><input type="checkbox" checked={add.addFees} onChange={e => setAdd(a => ({ ...a, addFees: e.target.checked }))} /> Add the monthly fee from this month to the end of the session</label>
          <button className="btn btn-primary btn-sm mb-4" disabled={!add.student || saving} onClick={() => act(() => transportAPI.assign(route._id, { studentId: add.student._id, stopName: add.stopName, addFees: add.addFees }), () => openRoute(route))}>Add to Route</button>
          {students.length > 0 && <div className="table-wrapper"><table><thead><tr><th>Stop</th><th>Student</th><th>Class</th><th>Parent</th><th /></tr></thead>
            <tbody>{students.map(s => <tr key={s._id}><td>{s.stopName}</td><td><strong>{s.name}</strong></td><td>{s.className}</td><td>{s.guardianName} {s.guardianMobile}</td>
              <td><button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => window.confirm(`Remove ${s.name} from this route? Unpaid fees from next month on are cancelled.`) && act(() => transportAPI.unassign(s._id), () => openRoute(route))}>Remove</button></td></tr>)}</tbody></table></div>}
        </>}
      </Modal>
    </div>
  );
}
