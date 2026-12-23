import React, { useCallback, useEffect, useRef, useState } from 'react';
import { withIcon } from '../../components/common/Icon';
import toast from 'react-hot-toast';
import { attendanceAPI } from '../../api';
import { Card } from '../../components/common';
import { errMsg, titleCase } from '../../utils/helpers';

const COLOR = { present: 'success', late: 'warning', leave: 'info', absent: 'danger' };
// Short beep: the person at the gate watches the queue, not the screen
const beep = (good) => {
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const o = ctx.createOscillator();
    o.frequency.value = good ? 880 : 220;
    o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (good ? 0.12 : 0.35));
  } catch { /* sound is optional */ }
};

export default function ScanAttendancePage() {
  const [log, setLog] = useState([]);
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const video = useRef();
  const input = useRef();
  const recent = useRef({}); // code → time, so one card held up is sent once

  const submit = useCallback(async (raw) => {
    const value = String(raw).trim();
    if (!value || Date.now() - (recent.current[value] || 0) < 5000) return;
    recent.current[value] = Date.now();
    const at = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    try {
      const { data } = (await attendanceAPI.scan(value)).data;
      beep(true);
      setLog(l => [{ id: `${value}${Date.now()}`, at, ...data }, ...l].slice(0, 100));
    } catch (err) {
      beep(false);
      setLog(l => [{ id: `${value}${Date.now()}`, at, code: value, error: errMsg(err) }, ...l].slice(0, 100));
    }
  }, []);

  useEffect(() => {
    if (!camera) return undefined;
    let stream, timer, stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let jsQR; // the reader is downloaded only when the camera is used
    const tick = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.videoWidth) {
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = v.videoWidth * scale; canvas.height = v.videoHeight * scale;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (found?.data) submit(found.data);
      }
      timer = setTimeout(tick, 200);
    };
    import('jsqr').then(m => { jsQR = m.default; })
      .then(() => navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } }) || Promise.reject(new Error('no camera')))
      .then(s => {
        if (stopped) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s; video.current.srcObject = s; video.current.play().catch(() => {}); tick();
      })
      .catch(() => { toast.error('The camera could not be opened. Allow camera access, or type the number below.'); setCamera(false); });
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [camera, submit]);

  const finish = async () => {
    if (!window.confirm('Finish scanning? Students who did not scan are marked absent and their parents are told. Classes with no scans are left for the teacher.')) return;
    setFinishing(true);
    try { toast.success((await attendanceAPI.finishScan()).data.message, { duration: 6000 }); }
    catch (err) { toast.error(errMsg(err)); } finally { setFinishing(false); }
  };
  const onSubmit = (e) => { e.preventDefault(); submit(code); setCode(''); input.current?.focus(); };
  const done = log.filter(l => !l.error && !l.already && !l.checkOut).length;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Scan Attendance</h1><p>Scan the QR code on the ID card. Staff scan once to come in and again to leave.</p></div>
        <button className="btn btn-outline" onClick={finish} disabled={finishing}>{finishing ? 'Saving...' : 'Finish and Mark Absent'}</button>
      </div>
      <div className="grid-2">
        <Card title="Scan">
          {camera && <video ref={video} className="scan-video mb-4" muted playsInline aria-label="Camera" />}
          <button className={`btn ${camera ? 'btn-ghost' : 'btn-primary'} mb-4`} onClick={() => setCamera(c => !c)}>{withIcon(camera ? 'Stop Camera' : '📷 Start Camera')}</button>
          <form onSubmit={onSubmit} style={{ display: 'flex', gap: 8 }}>
            <input ref={input} autoFocus className="form-input" value={code} onChange={e => setCode(e.target.value)} aria-label="Admission or employee number" placeholder="Admission or employee number" autoComplete="off" />
            <button className="btn btn-primary">Mark</button>
          </form>
          <p style={{ fontSize: '0.92rem', color: 'var(--gray-500)', marginTop: 10 }}>A USB barcode scanner also works: click in the box and scan.</p>
        </Card>
        <Card title={`Scanned now (${done})`}>
          <div aria-live="polite" style={{ maxHeight: 460, overflowY: 'auto' }}>
            {!log.length && <p style={{ color: 'var(--gray-500)', textAlign: 'center', padding: 24 }}>Nothing scanned yet.</p>}
            {log.map(l => (
              <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--gray-100)' }}>
                <div><strong>{l.name || l.code}</strong><div style={{ fontSize: '0.9rem', color: l.error ? 'var(--danger)' : 'var(--gray-500)' }}>{l.error || `${l.code}${l.className ? ` · ${l.className}` : ''}`}</div></div>
                <div style={{ textAlign: 'right' }}>{l.error ? <span className="badge badge-danger">Not marked</span>
                  : <span className={`badge badge-${COLOR[l.status]}`}>{l.checkOut ? 'Checked out' : titleCase(l.status)}</span>}
                  <div style={{ fontSize: '0.88rem', color: 'var(--gray-500)' }}>{l.at}{l.already && <> · <span>Already marked</span></>}</div></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
