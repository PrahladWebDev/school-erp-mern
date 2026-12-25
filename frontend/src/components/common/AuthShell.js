import React from 'react';
import { Link } from 'react-router-dom';
import { School } from 'lucide-react';
import LangSwitch from './LangSwitch';
import PolicyLinks from './PolicyLinks';

export const Brand = () => (
  <Link to="/" className="brand"><span className="brand-mark"><School size={20} aria-hidden="true" /></span><span>School ERP</span></Link>
);

// Frame for login, forgot password and reset password. `side` is the blackboard.
export default function AuthShell({ title, text, children, side }) {
  return (
    <div className={`auth ${side ? 'auth-wide' : ''}`}>
      <div className="auth-form">
        <header className="auth-top"><Brand /><LangSwitch /></header>
        <main>
          <h1>{title}</h1>
          {text && <p className="auth-text">{text}</p>}
          {children}
        </main>
        <PolicyLinks />
      </div>
      {side && <aside className="auth-side">{side}</aside>}
    </div>
  );
}
