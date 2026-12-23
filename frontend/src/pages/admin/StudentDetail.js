import React, { useCallback, useEffect, useState } from 'react';
import { Icon, withIcon } from '../../components/common/Icon';
import { useParams, useNavigate } from 'react-router-dom';
import { studentAPI, feesAPI, examAPI, attendanceAPI } from '../../api';
import { Card, PageLoader, Tabs, ProgressBar, Modal, Avatar } from '../../components/common';
import { Field, CredentialsModal } from '../../components/common/forms';
import { inr, fmtDate, todayStr, downloadPdf, errMsg, titleCase, nameOf } from '../../utils/helpers';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';

export default function StudentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [fees, setFees] = useState([]);
  const [results, setResults] = useState([]);
  const [tab, setTab] = useState('profile');
  const [loading, setLoading] = useState(true);
  const [credsModal, setCredsModal] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [receipts, setReceipts] = useState([]);
  const [attendance, setAttendance] = useState(null);
  const [tcForm, setTcForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [docType, setDocType] = useState('aadhaar');

  const year = useSelector(s => s.auth.school?.currentAcademicYear);
  const load = useCallback(() => {
    // Only the student record is essential; the other tabs may fail on their own
    const optional = (p) => p.catch(() => null);
    return Promise.all([
      studentAPI.getById(id),
      optional(feesAPI.getStudentFees(id)),
      optional(examAPI.getResults({ studentId: id })),
      optional(attendanceAPI.getStudentHistory(id, { academicYear: year }))
    ])
      .then(([sRes, fRes, rRes, aRes]) => {
        setStudent(sRes.data.data.student);
        setFees(fRes?.data.data.fees || []);
        setReceipts(fRes?.data.data.receipts || []);
        setResults(rRes?.data.data.results || []);
        setAttendance(aRes?.data.data.summary || null);
      })
      .catch(err => toast.error(errMsg(err, 'Failed to load student')))
      .finally(() => setLoading(false));
  }, [id, year]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <PageLoader />;
  if (!student) return <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--gray-400)' }}>Student not found</div>;

  const handleReset = async (guardianId) => {
    if (!window.confirm('Create a new password? The current one will stop working.')) return;
    setResetting(true);
    try {
      const { data } = guardianId ? await studentAPI.resetParent(id, guardianId) : await studentAPI.resetCredentials(id);
      setCredsModal([data.data]);
      load();
    } catch (err) { toast.error(errMsg(err, 'Failed to reset login')); }
    finally { setResetting(false); }
  };

  const certificate = async (type) => {
    let purpose;
    if (type !== 'tc') {
      purpose = window.prompt('Purpose (optional), e.g. bank account opening', '');
      if (purpose === null) return;
    }
    try {
      await downloadPdf(studentAPI.getCertificate(id, { type, purpose }), `${type}-${student.admissionNumber}.pdf`);
    } catch (err) { toast.error(errMsg(err, 'Could not create the certificate')); }
  };

  const issueTc = async () => {
    if (!tcForm.reason.trim()) return toast.error('Reason for leaving is required');
    setSaving(true);
    try {
      const { data } = await studentAPI.transfer(id, tcForm);
      toast.success(data.message);
      setTcForm(null);
      await load();
    } catch (err) {
      const message = errMsg(err, 'Failed to issue TC');
      if (err.response?.status === 409) setTcForm(f => ({ ...f, dues: message }));
      else toast.error(message);
    } finally { setSaving(false); }
  };

  const changeStatus = async (status) => {
    if (!window.confirm(`Mark ${nameOf(student)} as ${status}? ${status === 'active' ? 'The login will work again.' : 'The login will stop working.'}`)) return;
    try { await studentAPI.setStatus(id, status); toast.success(`Marked ${status}`); load(); }
    catch (err) { toast.error(errMsg(err)); }
  };

  const uploadDocument = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && file.size > 5 * 1024 * 1024) return toast.error('File must be under 5 MB');
    const fd = new FormData();
    fd.append('type', docType);
    fd.append('name', file.name);
    fd.append('document', file);
    setSaving(true);
    try { await studentAPI.uploadDoc(id, fd); toast.success('Document uploaded'); load(); }
    catch (err) { toast.error(errMsg(err, 'Upload failed')); }
    finally { setSaving(false); }
  };

  const removeDocument = async (docId) => {
    if (!window.confirm('Remove this document?')) return;
    try { await studentAPI.deleteDoc(id, docId); load(); } catch (err) { toast.error(errMsg(err)); }
  };

  const TABS = [
    { key: 'profile', label: 'Profile' },
    { key: 'fees', label: `Fees (${fees.length})` },
    { key: 'results', label: `Results (${results.length})` },
    { key: 'documents', label: `Documents (${student.documents?.length || 0})` },
  ];

  const Row = ({ label, value }) => (
    <div style={{ display: 'flex', padding: '9px 0', borderBottom: '1px solid var(--gray-100)' }}>
      <span style={{ width: 160, color: 'var(--gray-500)', fontSize: '0.97rem', flexShrink: 0 }}>{label}</span>
      <span style={{ fontWeight: 500, fontSize: '0.97rem' }}>{value || '—'}</span>
    </div>
  );

  const totalDue = fees.reduce((s, f) => s + (f.dueAmount || 0), 0);
  const STATUS_COLOR = { paid: 'success', partial: 'warning', pending: 'danger', overdue: 'danger', waived: 'gray' };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <Avatar src={student.photo?.url} name={nameOf(student)} size="xl" />
          <div><h1>{student.firstName} {student.lastName}</h1>
          <p>Adm. No: {student.admissionNumber} · {student.class?.name}{student.section ? ` - ${student.section}` : ''}</p></div>
        </div>
        <div className="row-actions">
          <button className="btn btn-ghost" onClick={() => navigate(-1)}>← Back</button>
          <button className="edit-only btn btn-ghost" onClick={() => handleReset()} disabled={resetting}><Icon e="🔑" size={16} /> Reset Login</button>
          {student.status === 'active'
            ? <button className="btn btn-outline" onClick={() => navigate(`/admin/fees/collect/${id}`)}><Icon e="💰" size={16} /> Collect Fee</button>
            : student.status !== 'transferred' && <button className="edit-only btn btn-outline" onClick={() => changeStatus('active')}>Make Active</button>}
          <button className="edit-only btn btn-primary" onClick={() => navigate(`/admin/students/${id}/edit`)}>Edit</button>
        </div>
      </div>

      <div className="row-actions mb-4">
        <button className="btn btn-ghost btn-sm" onClick={() => certificate('bonafide')}><Icon e="📄" size={16} /> Bonafide</button>
        <button className="btn btn-ghost btn-sm" onClick={() => certificate('character')}><Icon e="📄" size={16} /> Character</button>
        {student.transferDetails?.tcNumber
          ? <button className="btn btn-ghost btn-sm" onClick={() => certificate('tc')}><Icon e="📄" size={16} /> Download TC ({student.transferDetails.tcNumber})</button>
          : <button className="edit-only btn btn-ghost btn-sm" onClick={() => setTcForm({ reason: '', toSchool: '', date: todayStr(), conduct: 'Good' })}><Icon e="🚪" size={16} /> Issue TC</button>}
        {student.status === 'active' && <>
          <button className="edit-only btn btn-ghost btn-sm" onClick={() => changeStatus('graduated')}>Mark Passed Out</button>
          <button className="edit-only btn btn-ghost btn-sm" onClick={() => changeStatus('dropout')}>Mark Dropout</button>
        </>}
      </div>

      <div className="mb-4"><Tabs tabs={TABS} activeTab={tab} onTab={setTab} /></div>

      {tab === 'profile' && (
        <div className="grid-2">
          <Card title="Personal Details">
            <Row label="Full Name" value={`${student.firstName} ${student.lastName || ''}`} />
            <Row label="Gender" value={student.gender} />
            <Row label="Date of Birth" value={fmtDate(student.dateOfBirth)} />
            <Row label="Blood Group" value={student.bloodGroup} />
            <Row label="Category" value={student.category} />
            <Row label="Aadhar No." value={student.aadharNumber} />
            <Row label="Mobile" value={student.mobileNumber} />
            <Row label="Email" value={student.email} />
            <Row label="Status" value={<span className={`badge badge-${student.status === 'active' ? 'success' : 'gray'}`}>{student.status}</span>} />
          </Card>
          <Card title="Academic Details">
            <Row label="Admission No." value={student.admissionNumber} />
            <Row label="Roll No." value={student.rollNumber} />
            <Row label="Class" value={student.class?.name} />
            <Row label="Section" value={student.section} />
            <Row label="Academic Year" value={student.academicYear} />
            <Row label="Admission Date" value={fmtDate(student.admissionDate)} />
            <Row label="Previous School" value={[student.previousSchool?.name, student.previousSchool?.class].filter(Boolean).join(', ')} />
            <Row label="Address" value={['line1', 'village', 'taluka', 'district', 'state', 'pincode'].map(k => student.address?.current?.[k]).filter(Boolean).join(', ')} />
            <Row label="Attendance" value={attendance?.total ? `${attendance.percentage}% (${attendance.present + attendance.late} of ${attendance.total} days)` : null} />
            <Row label="Transport" value={student.transport?.routeId ? `${student.transport.routeId.name} · ${student.transport.stopName}` : null} />
            {student.guardians?.map((g, i) => (
              <div key={i}>
                <Row label={`Guardian ${i + 1}`} value={`${g.name} (${g.relation})`} />
                <Row label="Guardian Mobile" value={g.mobile} />
                {(g.mobile || g.email) && <Row label="Parent Login" value={
                  <button className="edit-only btn btn-ghost btn-sm" disabled={resetting} onClick={() => handleReset(g._id)}>{withIcon(g.userId ? '🔑 Reset password' : '+ Create login')}</button>} />}
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'fees' && (
        <Card title={`Fee Records — Due: ₹${totalDue.toLocaleString('en-IN')}`}>
          {fees.length === 0
            ? <p style={{ color: 'var(--gray-400)', textAlign: 'center', padding: 24 }}>No fee records</p>
            : <div className="table-wrapper"><table>
              <thead><tr><th>Fee Type</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Due Date</th></tr></thead>
              <tbody>
                {fees.map(fee => (
                  <tr key={fee._id}>
                    <td style={{ fontWeight: 500, textTransform: 'capitalize' }}>{fee.feeLabel || titleCase(fee.feeType)}</td>
                    <td>₹{(fee.totalAmount || 0).toLocaleString('en-IN')}</td>
                    <td style={{ color: 'var(--success)' }}>₹{(fee.paidAmount || 0).toLocaleString('en-IN')}</td>
                    <td style={{ color: 'var(--danger)', fontWeight: fee.dueAmount > 0 ? 600 : 400 }}>₹{(fee.dueAmount || 0).toLocaleString('en-IN')}</td>
                    <td><span className={`badge badge-${STATUS_COLOR[fee.status] || 'gray'}`}>{fee.status}</span></td>
                    <td>{fmtDate(fee.dueDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          }
          {receipts.length > 0 && <>
            <h4 style={{ margin: '20px 0 8px', fontSize: '1rem' }}>Receipts</h4>
            <div className="row-actions">
              {receipts.map(rc => (
                <button key={rc._id} className="btn btn-ghost btn-sm" onClick={() => downloadPdf(feesAPI.getReceipt(rc.receiptNumber), `${rc.receiptNumber}.pdf`).catch(err => toast.error(errMsg(err)))}>
                  <Icon e="📄" size={16} /> {rc.receiptNumber} · {inr(rc.totalAmount)}{rc.status === 'cancelled' ? ' (cancelled)' : ''}
                </button>
              ))}
            </div>
          </>}
        </Card>
      )}

      {tab === 'documents' && (
        <Card title="Documents" action={
          <div className="row-actions">
            <select className="form-select" style={{ width: 190 }} aria-label="Document type" value={docType} onChange={e => setDocType(e.target.value)}>
              {['aadhaar', 'birth_certificate', 'transfer_certificate', 'marksheet', 'photo', 'other'].map(t => <option key={t} value={t}>{titleCase(t)}</option>)}
            </select>
            <label className="edit-only btn btn-primary btn-sm">{saving ? 'Uploading...' : '+ Upload'}
              <input type="file" accept="image/jpeg,image/png,application/pdf" hidden disabled={saving} onChange={uploadDocument} />
            </label>
          </div>
        }>
          {!student.documents?.length
            ? <p style={{ color: 'var(--gray-400)', textAlign: 'center', padding: 24 }}>No documents uploaded. JPG, PNG or PDF, up to 5 MB.</p>
            : student.documents.map(d => (
              <div key={d._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--gray-100)' }}>
                <div><strong>{titleCase(d.type)}</strong> <span style={{ color: 'var(--gray-500)', fontSize: '0.92rem' }}>{d.name} · {fmtDate(d.uploadedAt)}</span></div>
                <div className="row-actions">
                  <a className="btn btn-ghost btn-sm" href={d.url} target="_blank" rel="noreferrer">Open</a>
                  <button className="edit-only btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => removeDocument(d._id)}>Remove</button>
                </div>
              </div>
            ))}
        </Card>
      )}

      {tab === 'results' && (
        results.length === 0
          ? <Card><p style={{ color: 'var(--gray-400)', textAlign: 'center', padding: 40 }}>No exam results yet</p></Card>
          : results.map(result => {
            const pct = result.obtainedPercentage || 0;
            const label = { pass: 'PASS', fail: 'FAIL', absent: 'ABSENT' }[result.result] || 'PENDING';
            return (
              <Card key={result._id} title={`${result.examName || result.examId?.name || 'Exam'} · ${result.className || ''} ${result.academicYear || ''}`} className="mb-4" action={
                label !== 'PENDING' && <button className="btn btn-ghost btn-sm" onClick={() => downloadPdf(examAPI.getReportCard(result.examId?._id, id), `report-card-${student.admissionNumber}.pdf`).catch(err => toast.error(errMsg(err)))}><Icon e="📄" size={16} /> Report Card</button>}>
                <div style={{ display: 'flex', gap: 32, marginBottom: 12 }}>
                  <div><div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--primary)' }}>{pct}%</div><div style={{ fontSize: '0.92rem', color: 'var(--gray-400)' }}>Score</div></div>
                  <div><div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{result.totalMarks}/{result.totalMaxMarks}</div><div style={{ fontSize: '0.92rem', color: 'var(--gray-400)' }}>Marks</div></div>
                  <div><div style={{ fontSize: '1.3rem', fontWeight: 700, color: result.result === 'pass' ? 'var(--success)' : result.result === 'fail' ? 'var(--danger)' : 'var(--gray-500)' }}>{label}</div><div style={{ fontSize: '0.92rem', color: 'var(--gray-400)' }}>Result</div></div>
                </div>
                <ProgressBar value={pct} />
                {result.marks?.length > 0 && (
                  <div className="table-wrapper mt-4"><table>
                    <thead><tr><th>Subject</th><th>Marks</th><th>Max</th><th>Status</th></tr></thead>
                    <tbody>
                      {result.marks.map((m, i) => (
                        <tr key={i}>
                          <td>{m.subjectName}</td>
                          <td style={{ fontWeight: 500 }}>{m.isAbsent ? 'AB' : m.marksObtained ?? '—'}</td>
                          <td>{m.maxMarks}</td>
                          <td>{m.isAbsent ? 'Absent' : m.marksObtained == null ? '—'
                            : <span className={`badge badge-${m.marksObtained >= m.passMarks ? 'success' : 'danger'}`}>{m.marksObtained >= m.passMarks ? 'Pass' : 'Fail'}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                )}
              </Card>
            );
          })
      )}

      {/* Promotion History */}
      {student.promotionHistory?.length > 0 && (
        <Card title="🎓 Promotion History" style={{ marginBottom: 20 }}>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>From Class</th>
                  <th>To Class</th>
                  <th>Academic Year</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {[...student.promotionHistory].reverse().map((h, i) => (
                  <tr key={i}>
                    <td style={{ color: 'var(--gray-400)', fontSize: '0.92rem' }}>{student.promotionHistory.length - i}</td>
                    <td>{h.fromClassName || '—'}{h.fromSection ? ` / ${h.fromSection}` : ''}</td>
                    <td>
                      <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                        {h.toClassName || '—'}{h.toSection ? ` / ${h.toSection}` : ''}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.92rem' }}>{h.fromAcademicYear} → {h.toAcademicYear}</span>
                    </td>
                    <td style={{ fontSize: '0.92rem', color: 'var(--gray-500)' }}>
                      {h.promotedAt ? fmtDate(h.promotedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal isOpen={!!tcForm} onClose={() => setTcForm(null)} title="Issue Transfer Certificate" footer={<>
        <button className="btn btn-ghost" onClick={() => setTcForm(null)}>Cancel</button>
        <button className="btn btn-danger" onClick={issueTc} disabled={saving || (tcForm?.dues && !tcForm.ignoreDues)}>{saving ? 'Issuing...' : 'Issue TC'}</button>
      </>}>
        {tcForm && <>
          <div className="note note-warning">The student will be marked as transferred and the login will stop working.</div>
          {tcForm.dues && (
            <div className="note note-danger">
              {tcForm.dues}
              <label style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <input type="checkbox" checked={!!tcForm.ignoreDues} onChange={e => setTcForm(f => ({ ...f, ignoreDues: e.target.checked }))} /> Issue the TC anyway
              </label>
            </div>
          )}
          <div className="form-grid">
            <Field label="Date of leaving" type="date" value={tcForm.date} onChange={v => setTcForm(f => ({ ...f, date: v }))} />
            <Field label="Conduct" value={tcForm.conduct} onChange={v => setTcForm(f => ({ ...f, conduct: v }))} options={['Excellent', 'Good', 'Satisfactory']} />
            <Field label="Reason for leaving" required full value={tcForm.reason} onChange={v => setTcForm(f => ({ ...f, reason: v }))} />
            <Field label="School joining next" full value={tcForm.toSchool} onChange={v => setTcForm(f => ({ ...f, toSchool: v }))} />
          </div>
        </>}
      </Modal>

      <CredentialsModal creds={credsModal} onClose={() => setCredsModal(null)} />
    </div>
  );
}
