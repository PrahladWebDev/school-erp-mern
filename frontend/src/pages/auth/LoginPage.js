import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { loginUser, clearError } from '../../store/slices/authSlice';
import AuthShell from '../../components/common/AuthShell';
import DemoLogins from '../../components/common/DemoLogins';
import { homePath, ROLE_LABELS } from '../../utils/roles';

// The demo list shows only when REACT_APP_SHOW_DEMO=true. Before a real school
// uses this site, remove that line from .env.production and set SEED_DEMO=false
// in backend/.env.
const SHOW_DEMO = process.env.REACT_APP_SHOW_DEMO === 'true';

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error, isAuthenticated, user } = useSelector(s => s.auth);
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [accounts, setAccounts] = useState(null);

  useEffect(() => { if (isAuthenticated && user) navigate(homePath(user.role), { replace: true }); }, [isAuthenticated, user, navigate]);
  useEffect(() => { if (error) { toast.error(error); dispatch(clearError()); } }, [error, dispatch]);

  // Fill the form so the visitor sees what is used, then log in
  const demoLogin = ({ email, password }) => {
    setForm({ email, password });
    dispatch(loginUser({ email, password }));
  };
  const submit = (e) => {
    e.preventDefault();
    if (!form.email || !form.password) return toast.error('Mobile number or email, and password are required');
    login();
  };
  // The same mobile and password can open several logins (two schools, or parent and student)
  const login = (accountId) => dispatch(loginUser({ ...form, ...(accountId && { accountId }) }))
    .then(({ payload }) => { if (payload?.choose) setAccounts(payload.choose); });

  if (accounts) {
    return (
      <AuthShell title="Choose an account" text="This mobile number is used for more than one login.">
        {accounts.map(a => (
          <button key={a.id} type="button" className="pick-account" disabled={loading} onClick={() => login(a.id)}>
            <strong translate="no">{a.name}</strong><span><span>{ROLE_LABELS[a.role]}</span>{a.school && <span translate="no"> · {a.school}</span>}</span>
          </button>
        ))}
        <p className="auth-link"><button type="button" className="btn btn-ghost" onClick={() => setAccounts(null)}>Back to Login</button></p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Log in to your school" text="Use your mobile number or email, and the password your school gave you." side={SHOW_DEMO && <DemoLogins disabled={loading} onPick={demoLogin} />}>
      <form onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="email">Mobile number or email</label>
          <input id="email" className="form-input" type="text" value={form.email} autoComplete="username" autoCapitalize="none" spellCheck={false} required onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="password">Password</label>
          <div className="pw-field">
            <input id="password" className="form-input" type={show ? 'text' : 'password'} value={form.password} autoComplete="current-password" required onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
            <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button>
          </div>
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}>{loading ? 'Logging in...' : 'Log in'}</button>
        <p className="auth-link"><Link to="/forgot-password">Forgot password?</Link></p>
      </form>
    </AuthShell>
  );
}
