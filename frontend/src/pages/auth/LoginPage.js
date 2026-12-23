import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { loginUser, clearError } from '../../store/slices/authSlice';
import toast from 'react-hot-toast';

const ROLE_REDIRECTS = {
  super_admin:  '/super-admin/dashboard',
  school_admin: '/admin/dashboard',
  teacher:      '/teacher/dashboard',
  parent:       '/parent/dashboard',
  student:      '/student/dashboard',
};

// Demo logins show only when REACT_APP_SHOW_DEMO=true. Remove that line from
// .env.production before a real school uses this site. The super admin is never listed.
const SHOW_DEMO = process.env.REACT_APP_SHOW_DEMO === 'true';

// Fixed-credential accounts created by backend/utils/seeder.js.
// Student & parent logins use a dynamically generated admission number, so
// they can't be listed here — they're printed to the console when the
// seed script runs instead.
const DEMO_ACCOUNTS = [
  {
    label: 'School Admin (DEMO2024)', email: 'admin@gramvidyalaya.in', password: 'Admin@1234',
    icon: '🏫', color: '#16a34a', bg: '#f0fdf4',
  },
  {
    label: 'Teacher — Ramesh Patil', email: 'ramesh.patil@demo2024.school', password: 'Teacher@1234',
    icon: '👨‍🏫', color: '#0284c7', bg: '#f0f9ff',
  },
  {
    label: 'Teacher — Sunita Shinde', email: 'sunita.shinde@demo2024.school', password: 'Teacher@1234',
    icon: '👩‍🏫', color: '#0284c7', bg: '#f0f9ff',
  },
  {
    label: 'Teacher — Prakash More', email: 'prakash.more@demo2024.school', password: 'Teacher@1234',
    icon: '👨‍🏫', color: '#0284c7', bg: '#f0f9ff',
  },
];

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error, isAuthenticated, user } = useSelector(s => s.auth);

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPwd, setShowPwd] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(ROLE_REDIRECTS[user.role] || '/dashboard', { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    if (error) { toast.error(error); dispatch(clearError()); }
  }, [error, dispatch]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.email || !form.password) return toast.error('Email and password are required');
    dispatch(loginUser(form));
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex',
      background: 'linear-gradient(135deg, var(--primary-dark) 0%, var(--primary) 50%, var(--primary-light) 100%)',
    }}>
      {/* Left panel — branding */}
      <div className="login-brand" style={{
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: 48, color: '#fff',
      }}>
        <div style={{ fontSize: '4rem', marginBottom: 16 }}>🏫</div>
        <h1 style={{ fontSize: '2.2rem', fontWeight: 800, marginBottom: 12, color: '#fff' }}>
          School ERP
        </h1>
        <p style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center', maxWidth: 320, lineHeight: 1.7 }}>
          Complete School Management System for Rural & Private Schools
        </p>
        <div style={{ marginTop: 40, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, maxWidth: 320 }}>
          {[
            { icon: '👨‍🎓', label: 'Students' }, { icon: '👩‍🏫', label: 'Teachers' },
            { icon: '💰', label: 'Fees' },        { icon: '📊', label: 'Reports' },
            { icon: '✅', label: 'Attendance' },  { icon: '📋', label: 'Exams' },
          ].map(f => (
            <div key={f.label} style={{
              background: 'rgba(255,255,255,.1)', borderRadius: 10,
              padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10,
              color: '#fff', fontSize: '0.875rem', fontWeight: 500,
            }}>
              <span style={{ fontSize: '1.2rem' }}>{f.icon}</span>{f.label}
            </div>
          ))}
        </div>
      </div>

      {/* Right panel — login form */}
      <div style={{
        width: '100%', maxWidth: 460, background: '#fff',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        padding: 48, borderRadius: '24px 0 0 24px',
      }}>
        <div style={{ width: '100%', maxWidth: 360 }}>
          <Link to="/" style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            fontSize: '0.8rem', color: 'var(--gray-400)', marginBottom: 24,
            textDecoration: 'none',
          }}>
            ← Back to home
          </Link>

          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <div style={{
              width: 56, height: 56, background: 'var(--primary)', borderRadius: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '1.6rem', margin: '0 auto 16px',
            }}>🏫</div>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--gray-900)' }}>Welcome back</h2>
            <p style={{ color: 'var(--gray-500)', fontSize: '0.875rem', marginTop: 4 }}>
              Sign in to your account
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Email Address <span className="required">*</span></label>
              <input
                className="form-input" type="email" placeholder="you@school.com"
                value={form.email} autoComplete="email" required
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password <span className="required">*</span></label>
              <div style={{ position: 'relative' }}>
                <input
                  className="form-input" type={showPwd ? 'text' : 'password'}
                  placeholder="Enter your password" value={form.password}
                  autoComplete="current-password" required style={{ paddingRight: 44 }}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                />
                <button type="button" onClick={() => setShowPwd(v => !v)} style={{
                  position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: '1rem', color: 'var(--gray-400)',
                }}>
                  {showPwd ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20, marginTop: -8 }}>
              <Link to="/forgot-password" style={{ fontSize: '0.8rem', color: 'var(--primary)' }}>
                Forgot password?
              </Link>
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={loading}
              style={{ justifyContent: 'center', padding: '12px', fontSize: '0.95rem' }}>
              {loading
                ? <><div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> Signing in...</>
                : 'Sign In'}
            </button>
          </form>

          {/* Demo credentials */}
          {SHOW_DEMO && <div style={{ marginTop: 28, padding: 16, background: 'var(--gray-50)', borderRadius: 12, border: '1px solid var(--gray-200)' }}>
            <p style={{ fontSize: '0.72rem', color: 'var(--gray-400)', marginBottom: 10, textAlign: 'center', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Demo Credentials
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto', paddingRight: 2 }}>
              {DEMO_ACCOUNTS.map(acc => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => setForm({ email: acc.email, password: acc.password })}
                  style={{
                    width: '100%', background: '#fff', border: `1.5px solid ${acc.color}30`,
                    borderRadius: 10, padding: '10px 14px', cursor: 'pointer',
                    textAlign: 'left', transition: 'all 0.15s',
                    display: 'flex', alignItems: 'center', gap: 10,
                  }}
                >
                  <div style={{
                    width: 34, height: 34, borderRadius: 8, background: acc.bg,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem',
                    flexShrink: 0,
                  }}>{acc.icon}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: acc.color }}>{acc.label}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--gray-400)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{acc.email}</div>
                  </div>
                  <div style={{ marginLeft: 'auto', fontSize: '0.65rem', color: 'var(--gray-300)', fontFamily: 'monospace', flexShrink: 0 }}>
                    {acc.password}
                  </div>
                </button>
              ))}
            </div>

            <p style={{ fontSize: '0.65rem', color: 'var(--gray-300)', marginTop: 10, textAlign: 'center', lineHeight: 1.5 }}>
              Student & parent accounts use an auto-generated admission number in their email (e.g. adm2600001@demo2024.school), password <code>Student@1234</code> / <code>Parent@1234</code> — printed to the console when the seed script runs.
            </p>
          </div>}
        </div>
      </div>

      <style>{`
        @media (max-width: 768px) {
          .login-brand { display: none !important; }
          div[style*="maxWidth: 460"] { border-radius: 0 !important; padding: 32px 24px !important; }
        }
      `}</style>
    </div>
  );
}
