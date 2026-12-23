import React, { useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { studentAPI } from '../../api';
import { Card, ProgressBar } from '../../components/common';
import { parseCsv, downloadCsv, errMsg } from '../../utils/helpers';

// Column title in the file → field sent to the server
const COLUMNS = [
  ['First Name', 'firstName', 'Asha'], ['Last Name', 'lastName', 'Rao'], ['Gender', 'gender', 'female'],
  ['Date of Birth', 'dateOfBirth', '15-08-2015'], ['Class', 'className', 'Class 5'], ['Section', 'section', 'A'],
  ['Roll No', 'rollNumber', ''], ['Admission No', 'admissionNumber', ''], ['Category', 'category', 'General'],
  ['Aadhaar', 'aadharNumber', ''], ['Student Mobile', 'mobileNumber', ''],
  ['Father Name', 'fatherName', 'Kiran Rao'], ['Father Mobile', 'fatherMobile', '9876543210'],
  ['Mother Name', 'motherName', 'Sunita Rao'], ['Mother Mobile', 'motherMobile', ''],
  ['Guardian Name', 'guardianName', ''], ['Guardian Mobile', 'guardianMobile', ''],
  ['Address', 'line1', ''], ['Village', 'village', ''], ['District', 'district', ''], ['State', 'state', ''], ['Pincode', 'pincode', '']
];
const REQUIRED = ['firstName', 'gender', 'dateOfBirth', 'className'];
const BATCH = 10;

// 15-08-2015, 15/8/2015 or 2015-08-15 → 2015-08-15 ('' when unclear)
const toIsoDate = (v) => {
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) m = [0, m[1], m[2], m[3]];
  else {
    const d = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!d) return '';
    m = [0, d[3], d[2], d[1]];
  }
  const iso = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !isNaN(date) && date.toISOString().slice(0, 10) === iso ? iso : '';
};

const readRows = (text) => {
  const [head, ...body] = parseCsv(text);
  if (!head) throw new Error('The file is empty');
  const clean = (s) => s.trim().toLowerCase().replace(/[^a-z]/g, '');
  const at = Object.fromEntries(COLUMNS.map(([title, key]) => [key, head.findIndex(h => clean(h) === clean(title))]));
  const missing = COLUMNS.filter(([, key]) => REQUIRED.includes(key) && at[key] < 0).map(c => c[0]);
  if (missing.length) throw new Error(`These columns are missing: ${missing.join(', ')}`);
  return body.map((cells, i) => {
    const row = { line: i + 2 };
    COLUMNS.forEach(([, key]) => { if (at[key] >= 0) row[key] = (cells[at[key]] || '').trim().replace(/^'/, ''); });
    const problems = REQUIRED.filter(k => !row[k]).map(k => `${COLUMNS.find(c => c[1] === k)[0]} is blank`);
    if (row.dateOfBirth) {
      const iso = toIsoDate(row.dateOfBirth);
      if (iso) row.dateOfBirth = iso; else problems.push('Date of Birth must be DD-MM-YYYY');
    }
    if (!row.fatherName && !row.motherName && !row.guardianName) problems.push('One parent or guardian name is needed');
    return { ...row, problems };
  });
};

export default function ImportStudentsPage() {
  const navigate = useNavigate();
  const { school } = useSelector(s => s.auth);
  const [rows, setRows] = useState([]);
  const [results, setResults] = useState(null);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);

  const good = rows.filter(r => !r.problems.length);
  const bad = rows.filter(r => r.problems.length);

  const pickFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setResults(null);
    try { setRows(readRows(await file.text())); }
    catch (err) { setRows([]); toast.error(err.message); }
  };

  const run = async () => {
    setBusy(true); setDone(0);
    const all = [];
    for (let i = 0; i < good.length; i += BATCH) {
      const batch = good.slice(i, i + BATCH);
      try {
        const { data } = await studentAPI.importRows({ academicYear: school?.currentAcademicYear, rows: batch.map(({ problems, ...r }) => r) });
        all.push(...data.data.results);
      } catch (err) {
        all.push(...batch.map(r => ({ line: r.line, ok: false, name: `${r.firstName} ${r.lastName || ''}`, error: errMsg(err, 'No reply from the server. Check the Students page before trying this row again.') })));
      }
      setDone(Math.min(i + BATCH, good.length));
    }
    setResults(all); setRows([]); setBusy(false);
  };

  const imported = results?.filter(r => r.ok) || [];
  const failed = results?.filter(r => !r.ok) || [];
  const saveLogins = () => downloadCsv('student-logins.csv', [
    ['Student', 'Admission No', 'Login For', 'Name', 'Login', 'Password'],
    ...imported.flatMap(r => r.loginCredentials.map(c => [r.name, r.admissionNumber, c.role, c.name, c.email, c.password]))
  ]);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left"><h1>Import Students</h1><p>Admit many students at once from a CSV file, for {school?.currentAcademicYear}</p></div>
        <button className="btn btn-ghost" disabled={busy} onClick={() => navigate('/admin/students')}>← Back</button>
      </div>

      {!results && <Card>
        <ol style={{ margin: '0 0 16px 18px', lineHeight: 1.9, fontSize: '1rem' }}>
          <li>Download the template and open it in Excel or Google Sheets.</li>
          <li>Fill one row per student. Class names must match the Classes page. Dates are DD-MM-YYYY.</li>
          <li>Save as CSV and choose the file here.</li>
        </ol>
        <div className="row-actions">
          <button className="btn btn-outline" onClick={() => downloadCsv('students-template.csv', [COLUMNS.map(c => c[0]), COLUMNS.map(c => c[2])])}><Icon e="⬇" size={16} /> Download Template</button>
          <label className="btn btn-primary">Choose CSV File<input type="file" accept=".csv,text/csv" hidden disabled={busy} onChange={pickFile} /></label>
        </div>
      </Card>}

      {rows.length > 0 && (
        <Card className="mt-4" title={`${good.length} rows ready, ${bad.length} with problems`} action={
          <button className="btn btn-primary" disabled={busy || !good.length} onClick={run}>{busy ? `Importing ${done} of ${good.length}...` : `Import ${good.length} Students`}</button>}>
          {busy && <div className="mb-4"><ProgressBar value={done} max={good.length} type="success" /></div>}
          {bad.length > 0 && <div className="note note-warning">Rows with problems are skipped. Fix them in the file and import them later.</div>}
          <div className="table-wrapper" style={{ maxHeight: 420, overflowY: 'auto' }}><table>
            <thead><tr><th>Row</th><th>Name</th><th>Class</th><th>Date of Birth</th><th>Parent</th><th>Check</th></tr></thead>
            <tbody>{[...bad, ...good].slice(0, 200).map(r => (
              <tr key={r.line}>
                <td>{r.line}</td><td>{r.firstName} {r.lastName}</td><td>{r.className} {r.section}</td><td>{r.dateOfBirth}</td>
                <td>{r.fatherName || r.motherName || r.guardianName}</td>
                <td style={{ color: r.problems.length ? 'var(--danger)' : 'var(--success)' }}>{r.problems.join('; ') || 'OK'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      )}

      {results && (
        <Card title={`${imported.length} students imported, ${failed.length} failed`} action={<button className="btn btn-ghost btn-sm" onClick={() => setResults(null)}>Import Another File</button>}>
          {imported.length > 0 && (
            <div className="note note-warning">
              Download the login details now. The passwords cannot be shown again.
              <div style={{ marginTop: 8 }}><button className="btn btn-primary btn-sm" onClick={saveLogins}><Icon e="⬇" size={16} /> Download Logins</button></div>
            </div>
          )}
          {failed.map(r => <div key={r.line} style={{ fontSize: '0.97rem', padding: '6px 0' }}><strong>Row {r.line} {r.name}:</strong> <span style={{ color: 'var(--danger)' }}>{r.error}</span></div>)}
        </Card>
      )}
    </div>
  );
}
